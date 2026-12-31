-- Questions the chat could not answer, so that customers can add the missing answers.
-- Needs database update 024. Safe to run more than once.
begin;

-- Holds a short, general version of each question, never the visitor's own words or details.
create table if not exists public.chat_unanswered_questions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  is_test boolean not null,
  question text not null check (char_length(question) between 1 and 200),
  question_key text not null,
  language text not null check (language in ('en','es')),
  times integer not null default 1,
  status text not null default 'open' check (status in ('open','answered','dismissed')),
  first_asked timestamptz not null default clock_timestamp(),
  last_asked timestamptz not null default clock_timestamp(),
  unique (customer_id,is_test,question_key)
);
alter table public.chat_unanswered_questions enable row level security;
revoke all on public.chat_unanswered_questions from public,anon,authenticated,service_role;

-- "Do you take walk-ins?" and "do you take walk-ins" count as one question. Only filler words are ignored,
-- so questions about different things are never merged.
create or replace function public.chat_question_key(p_question text)
returns text language sql immutable set search_path='' as $$
  select coalesce(string_agg(word,' ' order by word),'') from (
    select distinct word from regexp_split_to_table(
      translate(lower(p_question),'áéíóúüñÁÉÍÓÚÜÑ','aeiouunaeiouun'),'[^a-z0-9]+') word
    where word<>'' and word not in ('a','an','the','do','does','is','are','you','your','i','my','can','of','to',
      'el','la','los','las','un','una','de','su','sus','se','es','son','usted','ustedes')
  ) words;
$$;

-- Used by the chat server only. The request decides which customer the question belongs to.
create or replace function public.chat_record_unanswered(p_request uuid,p_question text,p_language text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  cleaned text := left(btrim(regexp_replace(coalesce(p_question,''),'[[:space:]]+',' ','g')),200);
  words text := public.chat_question_key(cleaned);
  target uuid;
  test boolean;
begin
  if words='' or p_language is null or p_language not in ('en','es') then return false; end if;
  select s.customer_id,s.mode='preview' into target,test
  from public.chat_requests r join public.chat_sessions s on s.id=r.session_id where r.id=p_request;
  if not found then return false; end if;
  insert into public.chat_unanswered_questions as q (customer_id,is_test,question,question_key,language)
  values (target,test,cleaned,words,p_language)
  on conflict (customer_id,is_test,question_key) do update set
    -- A question asked again after it was answered needs another look. Dismissed ones stay dismissed.
    times=case when q.status='answered' then 1 else q.times+1 end,
    status=case when q.status='answered' then 'open' else q.status end,
    last_asked=clock_timestamp();
  delete from public.chat_unanswered_questions q where q.customer_id=target and q.is_test=test and (
    q.last_asked<now()-interval '90 days' or q.id not in (
      select k.id from public.chat_unanswered_questions k where k.customer_id=target and k.is_test=test
      order by k.last_asked desc limit 300));
  return true;
end;
$$;

create or replace function public.chat_unanswered_list(p_customer uuid,p_test boolean,p_status text)
returns table(id uuid,customer_id uuid,question text,language text,times integer,status text,first_asked timestamptz,last_asked timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare
  is_admin boolean := exists (select 1 from public.platform_admins a where a.user_id=(select auth.uid()));
begin
  if not is_admin and (p_customer is null or p_test is distinct from false or not public.chat_can_edit_business_info(p_customer)) then
    raise exception 'Website access required.' using errcode='42501';
  end if;
  if p_test is null or p_status is null or p_status not in ('open','answered','dismissed') then
    raise exception 'Choose a valid list.' using errcode='22023';
  end if;
  return query select q.id,q.customer_id,q.question,q.language,q.times,q.status,q.first_asked,q.last_asked
  from public.chat_unanswered_questions q
  where (p_customer is null or q.customer_id=p_customer) and q.is_test=p_test and q.status=p_status
    and q.last_asked>=now()-interval '90 days'
  order by q.times desc,q.last_asked desc,q.id limit 100;
end;
$$;

-- Finds a question the caller may change and locks it until the change is saved.
create or replace function public.chat_lock_question(p_id uuid)
returns public.chat_unanswered_questions language plpgsql set search_path='' as $$
declare
  found_question public.chat_unanswered_questions%rowtype;
begin
  select * into found_question from public.chat_unanswered_questions q where q.id=p_id;
  if not found or not public.chat_can_edit_business_info(found_question.customer_id)
    or (found_question.is_test and not exists (select 1 from public.platform_admins a where a.user_id=(select auth.uid()))) then
    raise exception 'This question is no longer available.' using errcode='42501';
  end if;
  perform 1 from public.customers c where c.id=found_question.customer_id for update;
  select * into found_question from public.chat_unanswered_questions q where q.id=p_id for update;
  if not found then raise exception 'This question is no longer available.' using errcode='42501'; end if;
  return found_question;
end;
$$;

create or replace function public.set_chat_question_status(p_id uuid,p_status text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_status is null or p_status not in ('open','answered','dismissed') then
    raise exception 'Choose a valid status.' using errcode='22023';
  end if;
  perform public.chat_lock_question(p_id);
  update public.chat_unanswered_questions set status=p_status where id=p_id;
end;
$$;

-- Adds the answer to Business info, where the chat uses it right away, and closes the question.
create or replace function public.answer_chat_question(p_id uuid,p_question text,p_answer text)
returns void language plpgsql security definer set search_path='' as $$
declare
  target public.chat_unanswered_questions%rowtype;
  current jsonb;
  info jsonb;
  faq jsonb := jsonb_build_object('question',p_question,'answer',p_answer);
  others jsonb;
begin
  target := public.chat_lock_question(p_id);
  current := public.chat_business_info_current(target.customer_id);
  info := current->'info';
  -- A new answer to a question that is already listed replaces the old one.
  select coalesce(jsonb_agg(f.value order by f.ordinality),'[]'::jsonb) into others
  from jsonb_array_elements(coalesce(info->'faqs','[]'::jsonb)) with ordinality f
  where public.chat_question_key(f.value->>'question')<>public.chat_question_key(p_question);
  if jsonb_array_length(others)>=30 then
    raise exception 'Business info already has 30 common questions. Remove one there first.' using errcode='22023';
  end if;
  perform public.save_chat_business_info(target.customer_id,
    info || jsonb_build_object('faqs',others || jsonb_build_array(faq)),(current->>'version')::bigint);
  update public.chat_unanswered_questions set status='answered' where id=p_id;
end;
$$;

revoke all on function public.chat_question_key(text),public.chat_record_unanswered(uuid,text,text),
  public.chat_unanswered_list(uuid,boolean,text),public.chat_lock_question(uuid),public.set_chat_question_status(uuid,text),
  public.answer_chat_question(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.chat_record_unanswered(uuid,text,text) to service_role;
grant execute on function public.chat_unanswered_list(uuid,boolean,text),public.set_chat_question_status(uuid,text),
  public.answer_chat_question(uuid,text,text) to authenticated;
commit;

notify pgrst,'reload schema';
