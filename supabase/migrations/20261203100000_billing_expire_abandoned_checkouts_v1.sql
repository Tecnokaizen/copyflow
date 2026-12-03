-- ONB-05 / ONB-06 · Caducidad de checkouts abandonados e informe de altas pendientes.
-- Change: add-abandoned-checkout-expiry. Migración aditiva: solo una función nueva.
--
-- Hasta ahora un intento `creating`/`open` solo pasaba a `expired` cuando el mismo
-- tenant iniciaba otro checkout (prepare_billing_checkout_attempt_v2). Esta función
-- aplica el mismo criterio (expires_at + 2 minutos de gracia) sin esperar a ese
-- tenant. No llama a Stripe, no toca intentos en otros estados y no modifica
-- tenants: solo cuenta los `pending_billing` antiguos.

create or replace function public.expire_abandoned_checkout_attempts_v1(
  p_limit integer default 200,
  p_pending_days integer default 30
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
as $function$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 200), 1), 1000);
  v_days integer := least(greatest(coalesce(p_pending_days, 30), 1), 365);
  v_expiry_grace interval := interval '2 minutes';
  v_expired integer := 0;
  v_pending integer := 0;
begin
  with due as (
    select a.id
    from public.billing_checkout_attempts a
    where a.status = any (array['creating'::text, 'open'::text])
      and a.expires_at + v_expiry_grace <= pg_catalog.now()
    order by a.expires_at
    limit v_limit
    for update skip locked
  )
  update public.billing_checkout_attempts a
  set status = 'expired',
      updated_at = pg_catalog.now()
  from due
  where a.id = due.id;

  get diagnostics v_expired = row_count;

  select pg_catalog.count(*)::integer
  into v_pending
  from public.tenants t
  where t.provisioning_state = 'pending_billing'
    and t.created_at <= pg_catalog.now() - pg_catalog.make_interval(days => v_days);

  return pg_catalog.jsonb_build_object(
    'expired', v_expired,
    'pending_threshold_days', v_days,
    'pending_billing_over_threshold', v_pending
  );
end;
$function$;

comment on function public.expire_abandoned_checkout_attempts_v1(integer, integer) is
  'Service-only job: expires abandoned checkout attempts (creating/open past expires_at + grace) and reports old pending_billing tenants without changing them. Never calls Stripe.';

revoke all on function public.expire_abandoned_checkout_attempts_v1(integer, integer) from public;
revoke all on function public.expire_abandoned_checkout_attempts_v1(integer, integer) from anon;
revoke all on function public.expire_abandoned_checkout_attempts_v1(integer, integer) from authenticated;
grant execute on function public.expire_abandoned_checkout_attempts_v1(integer, integer) to service_role;
