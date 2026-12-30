-- Business info that customers keep up to date themselves: hours, prices and FAQs.
-- Safe to run more than once. Existing chatbot knowledge is not changed.
begin;

-- Every save adds a version. The newest version is the one the chat uses.
create table if not exists public.chat_business_info_versions (
  id bigint generated always as identity primary key,
  customer_id uuid not null references public.customers(id) on delete cascade,
  info jsonb not null,
  saved_at timestamptz not null default clock_timestamp(),
  saved_by uuid references auth.users(id) on delete set null,
  by_admin boolean not null default false
);
create index if not exists chat_business_info_versions_latest_idx
  on public.chat_business_info_versions(customer_id,id desc);
alter table public.chat_business_info_versions enable row level security;
revoke all on public.chat_business_info_versions from public,anon,authenticated,service_role;

create or replace function public.chat_clean_info_text(p_value jsonb,p_label text,p_max integer,p_required boolean)
returns text language plpgsql immutable set search_path='' as $$
declare
  cleaned text;
begin
  if p_value is not null and jsonb_typeof(p_value) not in ('string','null') then
    raise exception '% must be text.',p_label using errcode='22023';
  end if;
  cleaned := btrim(regexp_replace(coalesce(p_value #>> '{}',''),'[[:space:]]+',' ','g'));
  if p_required and cleaned='' then
    raise exception '% cannot be blank.',p_label using errcode='22023';
  end if;
  if char_length(cleaned)>p_max then
    raise exception '% must be % characters or fewer.',p_label,p_max using errcode='22023';
  end if;
  return cleaned;
end;
$$;

-- An empty list means closed. 00:00 to 24:00 means open all day.
-- A closing time earlier than the opening time means the next morning.
create or replace function public.chat_clean_info_periods(p_periods jsonb,p_label text)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  period jsonb;
  opens text;
  closes text;
  previous_close text;
  cleaned jsonb := '[]'::jsonb;
begin
  if p_periods is null or jsonb_typeof(p_periods)<>'array' or jsonb_array_length(p_periods)>2 then
    raise exception 'Check the hours for %.',p_label using errcode='22023';
  end if;
  for period in select value from jsonb_array_elements(p_periods) loop
    opens := period->>'open';
    closes := period->>'close';
    if opens is null or closes is null or opens !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or closes !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$' or opens=closes then
      raise exception 'Enter an opening and closing time for %.',p_label using errcode='22023';
    end if;
    if previous_close is not null and opens<=previous_close then
      raise exception 'The second opening time for % must be after the first closing time.',p_label using errcode='22023';
    end if;
    -- Nothing can follow a period that runs past midnight.
    previous_close := case when closes<opens then '24:00' else closes end;
    cleaned := cleaned || jsonb_build_object('open',opens,'close',closes);
  end loop;
  return cleaned;
end;
$$;

-- Rebuilds the document from known fields, so nothing unexpected is stored.
create or replace function public.chat_clean_business_info(p_info jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  cleaned jsonb := '{}'::jsonb;
  items jsonb;
  item jsonb;
  day record;
  list_key text;
  rebuilt jsonb;
  days jsonb := '{}'::jsonb;
  special_date date;
  seen date[] := '{}';
  zone text;
begin
  if p_info is null or jsonb_typeof(p_info)<>'object' or octet_length(p_info::text)>60000 then
    raise exception 'Business info could not be read.' using errcode='22023';
  end if;

  if jsonb_typeof(p_info->'days')='object' then
    for day in select * from (values ('mon','Monday'),('tue','Tuesday'),('wed','Wednesday'),
      ('thu','Thursday'),('fri','Friday'),('sat','Saturday'),('sun','Sunday')) d(key,label) loop
      days := days || jsonb_build_object(day.key,public.chat_clean_info_periods(p_info->'days'->day.key,day.label));
    end loop;
    cleaned := cleaned || jsonb_build_object('days',days);
  elsif coalesce(jsonb_typeof(p_info->'days'),'null')<>'null' then
    raise exception 'Check your weekly hours.' using errcode='22023';
  end if;

  foreach list_key in array array['special','prices','faqs'] loop
    items := coalesce(nullif(p_info->list_key,'null'::jsonb),'[]'::jsonb);
    if jsonb_typeof(items)<>'array' or exists (select 1 from jsonb_array_elements(items) e where jsonb_typeof(e.value)<>'object') then
      raise exception 'Business info could not be read.' using errcode='22023';
    end if;
    if jsonb_array_length(items)>(case list_key when 'prices' then 40 else 30 end) then
      raise exception 'You can add up to 30 special dates, 40 prices and 30 FAQs.' using errcode='22023';
    end if;
    rebuilt := '[]'::jsonb;
    for item in select value from jsonb_array_elements(items) loop
      if list_key='special' then
        if coalesce(item->>'date','') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then
          raise exception 'Choose a date for each holiday or special day.' using errcode='22023';
        end if;
        begin
          special_date := (item->>'date')::date;
        exception when datetime_field_overflow or invalid_datetime_format then
          raise exception 'Choose a date for each holiday or special day.' using errcode='22023';
        end;
        if special_date=any(seen) then
          raise exception 'Each special date can be listed once.' using errcode='22023';
        end if;
        seen := seen || special_date;
        rebuilt := rebuilt || jsonb_build_object('date',item->>'date',
          'label',public.chat_clean_info_text(item->'label','Special date name',80,false),
          'periods',public.chat_clean_info_periods(item->'periods',to_char(special_date,'FMMonth FMDD')));
      elsif list_key='prices' then
        rebuilt := rebuilt || jsonb_build_object(
          'name',public.chat_clean_info_text(item->'name','Service name',120,true),
          'price',public.chat_clean_info_text(item->'price','Price',60,true),
          'note',public.chat_clean_info_text(item->'note','Price note',200,false));
      else
        rebuilt := rebuilt || jsonb_build_object(
          'question',public.chat_clean_info_text(item->'question','Question',200,true),
          'answer',public.chat_clean_info_text(item->'answer','Answer',800,true));
      end if;
    end loop;
    if list_key='special' then
      select coalesce(jsonb_agg(e.value order by e.value->>'date'),'[]'::jsonb) into rebuilt from jsonb_array_elements(rebuilt) e;
    end if;
    cleaned := cleaned || jsonb_build_object(list_key,rebuilt);
  end loop;

  cleaned := cleaned || jsonb_build_object('hours_note',public.chat_clean_info_text(p_info->'hours_note','Hours note',300,false));
  zone := public.chat_clean_info_text(p_info->'timezone','Time zone',80,false);
  if zone<>'' and not exists (select 1 from pg_catalog.pg_timezone_names where name=zone) then
    raise exception 'Choose a valid time zone.' using errcode='22023';
  end if;
  if zone='' and (cleaned ? 'days' or jsonb_array_length(cleaned->'special')>0) then
    raise exception 'Choose the time zone for your hours.' using errcode='22023';
  end if;
  cleaned := cleaned || jsonb_build_object('timezone',zone);
  if char_length(cleaned::text)>16000 then
    raise exception 'That is more than the chat can use. Shorten or remove some answers.' using errcode='22023';
  end if;
  return cleaned;
end;
$$;

-- Administrators can use every website. Customers need access to this website and any subscription plan.
create or replace function public.chat_can_edit_business_info(p_customer uuid)
returns boolean language sql volatile security definer set search_path='' as $$
  select exists (select 1 from public.platform_admins a where a.user_id=auth.uid())
    or exists (select 1 from public.chat_website_members m join public.customers c on c.id=m.customer_id
      where m.customer_id=p_customer and m.user_id=auth.uid() and c.subscription_account_id is not null);
$$;

create or replace function public.chat_business_info_current(p_customer uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  latest public.chat_business_info_versions%rowtype;
begin
  if not public.chat_can_edit_business_info(p_customer) then
    raise exception 'Website access required.' using errcode='42501';
  end if;
  select * into latest from public.chat_business_info_versions v where v.customer_id=p_customer order by v.id desc limit 1;
  return jsonb_build_object('version',latest.id,'saved_at',latest.saved_at,'info',coalesce(latest.info,'{}'::jsonb));
end;
$$;

create or replace function public.save_chat_business_info(p_customer uuid,p_info jsonb,p_expected bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  latest public.chat_business_info_versions%rowtype;
  cleaned jsonb;
begin
  if not public.chat_can_edit_business_info(p_customer) then
    raise exception 'Website access required.' using errcode='42501';
  end if;
  perform 1 from public.customers c where c.id=p_customer for update;
  -- Recheck after waiting for the lock in case access was removed meanwhile.
  if not found or not public.chat_can_edit_business_info(p_customer) then
    raise exception 'Website access required.' using errcode='42501';
  end if;
  cleaned := public.chat_clean_business_info(p_info);
  select * into latest from public.chat_business_info_versions v where v.customer_id=p_customer order by v.id desc limit 1;
  if latest.info is not distinct from cleaned then
    return jsonb_build_object('version',latest.id,'saved_at',latest.saved_at,'info',latest.info);
  end if;
  if latest.id is distinct from p_expected then
    raise exception 'Someone else changed this business info. Reopen the page to see the latest version.' using errcode='PT409';
  end if;
  insert into public.chat_business_info_versions(customer_id,info,saved_by,by_admin)
  values (p_customer,cleaned,auth.uid(),exists (select 1 from public.platform_admins a where a.user_id=auth.uid()))
  returning * into latest;
  delete from public.chat_business_info_versions v where v.customer_id=p_customer and v.id not in (
    select k.id from public.chat_business_info_versions k where k.customer_id=p_customer order by k.id desc limit 50);
  return jsonb_build_object('version',latest.id,'saved_at',latest.saved_at,'info',latest.info);
end;
$$;

create or replace function public.chat_business_info_history(p_customer uuid)
returns table(version bigint,saved_at timestamptz,saved_by text,by_admin boolean,info jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists (select 1 from public.platform_admins a where a.user_id=auth.uid()) then
    raise exception 'Administrator required.' using errcode='42501';
  end if;
  return query select v.id,v.saved_at,u.email::text,v.by_admin,v.info
    from public.chat_business_info_versions v left join auth.users u on u.id=v.saved_by
    where v.customer_id=p_customer order by v.id desc limit 50;
end;
$$;

-- Used by the chat server only.
create or replace function public.chat_business_info(p_bot text)
returns jsonb language sql stable security definer set search_path='' as $$
  select v.info from public.chat_business_info_versions v join public.customers c on c.id=v.customer_id
  where c.bot_slug=p_bot order by v.id desc limit 1;
$$;

revoke all on function public.chat_clean_info_text(jsonb,text,integer,boolean),public.chat_clean_info_periods(jsonb,text),
  public.chat_clean_business_info(jsonb),public.chat_can_edit_business_info(uuid),public.chat_business_info_current(uuid),
  public.save_chat_business_info(uuid,jsonb,bigint),public.chat_business_info_history(uuid),public.chat_business_info(text)
  from public,anon,authenticated,service_role;
grant execute on function public.chat_business_info_current(uuid),public.save_chat_business_info(uuid,jsonb,bigint),
  public.chat_business_info_history(uuid) to authenticated;
grant execute on function public.chat_business_info(text) to service_role;
commit;

notify pgrst,'reload schema';
