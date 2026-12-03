-- Rollback for 20261204100000_billing_dunning_grace_v1.sql
-- (add-subscription-dunning-and-recovery, migración A).
--
-- Retira el trigger, las funciones, las dos tablas de billing_private y la
-- columna past_due_since, y restaura el envoltorio SQL de submit_kiosk_order
-- de 20260930140000_kiosk_payload_v2. No hay datos de negocio que perder: el
-- registro de avisos y la configuración son operativos.
-- Antes de ejecutar: confirmar que ninguna versión desplegada llama a
-- resolve_tenant_billing_access_v1 ni a los RPC de avisos.

begin;

-- Kiosk: envoltorio original (sin puerta).
create or replace function public.submit_kiosk_order(
  p_tenant_slug text,
  p_client_key text,
  p_issued_at bigint,
  p_purpose text,
  p_binding text,
  p_signature text,
  p_permit_id uuid,
  p_submission_id uuid,
  p_title text,
  p_service_id uuid,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_description text,
  p_description_plain text,
  p_due_at timestamptz,
  p_observations text
)
  returns jsonb
  language sql
  volatile
  security definer
  set search_path to ''
  as $function$
    select kiosk_private.submit_kiosk_order(
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
      $15, $16, $17
    );
$function$;

drop function if exists public.list_due_restriction_notices_v1(integer);
drop function if exists public.finish_dunning_notification_v1(uuid, boolean, text, text);
drop function if exists public.claim_dunning_notification_v1(uuid, text);
drop function if exists billing_private.tenant_entries_blocked_v1(uuid);
drop function if exists public.resolve_tenant_billing_access_v1(uuid);
drop function if exists billing_private.tenant_billing_access_v1(uuid);
drop function if exists billing_private.billing_access_state_v1(text, text, timestamptz, timestamptz, integer);

drop table if exists billing_private.dunning_notifications;
drop table if exists billing_private.dunning_settings;

drop trigger if exists subscriptions_past_due_since on public.subscriptions;
drop function if exists billing_private.tg_subscriptions_past_due_since();

alter table public.subscriptions drop column if exists past_due_since;

commit;
