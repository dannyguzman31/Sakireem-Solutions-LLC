-- Lets the chat offer a short contact form when a visitor seems interested. Safe to rerun.
-- Run after updates 001-030, in Sakireem Chat Manager's SQL Editor. Starts switched off for every business.
begin;

alter table public.customer_chat_widgets
  add column if not exists lead_offer_enabled boolean not null default false;

-- Same as update 023, plus the new switch.
create or replace function public.chat_widget_config(p_bot text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('name',c.business_name,'site_origin',w.site_origin,'contact_url',w.contact_url,
    'public_phone',w.public_phone,'public_phone_sms',w.public_phone_sms,'public_email',w.public_email,
    'greeting_en',w.greeting_en,'greeting_es',w.greeting_es,'language_mode',w.language_mode,
    'is_live',w.is_live,'enabled',c.chatbot_enabled,
    'phone_mode',case when coalesce(p.advanced_intake,a.id is null) then w.phone_mode else 'off' end,
    'address_mode',case when coalesce(p.advanced_intake,a.id is null) then w.address_mode else 'off' end,
    'service_visit_enabled',coalesce(p.advanced_intake,a.id is null) and w.service_visit_enabled,
    'quote_button_enabled',w.quote_button_enabled,'lead_offer_enabled',w.lead_offer_enabled,
    'booking_embed_enabled',coalesce(a.plan_code='agency',false) and w.booking_mode='acuity_embed' and w.booking_button_enabled,
    'booking_embed_mode',case when a.plan_code='agency' and w.booking_button_enabled
      and w.booking_mode in ('acuity_embed','booking_embed') then w.booking_mode end,
    'booking_url',case when w.booking_button_enabled then w.booking_url end,
    'brand_accent',case when p.custom_branding then w.brand_accent end,
    'brand_logo_url',case when p.custom_branding then w.brand_logo_url end,
    'brand_badge_hidden',coalesce(p.remove_brand_badge,false) and w.brand_badge_hidden)
  from public.customers c
  join public.customer_chat_widgets w on w.customer_id=c.id
  left join public.chat_subscription_accounts a on a.id=c.subscription_account_id
  left join public.chat_plans p on p.code=a.plan_code
  where c.bot_slug=p_bot;
$$;

create or replace function public.save_chat_lead_offer(p_customer uuid,p_enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from public.platform_admins where user_id=(select auth.uid())) then
    raise exception 'Only Sakireem can change this setting.' using errcode='42501';
  end if;
  if p_enabled is null then raise exception 'Choose on or off.' using errcode='22023'; end if;
  update public.customer_chat_widgets set lead_offer_enabled=p_enabled where customer_id=p_customer;
  if not found then raise exception 'Save chatbot setup first.' using errcode='22023'; end if;
end;
$$;

revoke all on function public.save_chat_lead_offer(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.save_chat_lead_offer(uuid,boolean) to authenticated;

commit;
