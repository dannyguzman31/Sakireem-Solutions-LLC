-- Adds the public phone and email shown to chat visitors. Safe to rerun.
-- Run after updates 001-022, in Sakireem Chat Manager's SQL Editor.
-- These are separate from customers.contact_email, which receives lead alerts and stays private.
begin;

alter table public.customer_chat_widgets
  add column if not exists public_phone text,
  add column if not exists public_phone_sms boolean not null default false,
  add column if not exists public_email text;

alter table public.customer_chat_widgets
  drop constraint if exists customer_chat_widgets_public_phone_check,
  drop constraint if exists customer_chat_widgets_public_email_check,
  add constraint customer_chat_widgets_public_phone_check check (public_phone is null or (
    public_phone ~ '^[+]?[0-9(). -]+$' and length(public_phone) <= 30
    and length(regexp_replace(public_phone,'[^0-9]','','g')) between 7 and 15)),
  add constraint customer_chat_widgets_public_email_check check (public_email is null or (
    length(public_email) <= 254 and public_email ~ '^[^[:space:]@,;<>?&"'']+@[^[:space:]@,;<>?&"'']+[.][^[:space:]@,;<>?&"'']+$'));

-- Same as update 021, plus the three public contact fields.
create or replace function public.chat_widget_config(p_bot text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('name',c.business_name,'site_origin',w.site_origin,'contact_url',w.contact_url,
    'public_phone',w.public_phone,'public_phone_sms',w.public_phone_sms,'public_email',w.public_email,
    'greeting_en',w.greeting_en,'greeting_es',w.greeting_es,'language_mode',w.language_mode,
    'is_live',w.is_live,'enabled',c.chatbot_enabled,
    'phone_mode',case when coalesce(p.advanced_intake,a.id is null) then w.phone_mode else 'off' end,
    'address_mode',case when coalesce(p.advanced_intake,a.id is null) then w.address_mode else 'off' end,
    'service_visit_enabled',coalesce(p.advanced_intake,a.id is null) and w.service_visit_enabled,
    'quote_button_enabled',w.quote_button_enabled,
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

commit;
