-- Rollback for 20261204130000_orders_clients_select_active_tenant_ids_v1.sql.
--
-- Restaura las dos políticas SELECT con is_tenant_member(tenant_id) y elimina
-- active_tenant_ids(). No toca datos. Las políticas se restauran ANTES de
-- eliminar la función, que de otro modo estaría referenciada.
--
-- Historial de migraciones: este script NO modifica supabase_migrations. Tras
-- ejecutarlo en un entorno gestionado con la CLI, hay que marcar la migración
-- como revertida, con la versión que figure en el historial de ese entorno:
--   supabase migration repair --status reverted 20261204130000 --db-url <url>
-- (equivale a borrar esa fila de supabase_migrations.schema_migrations). Sin
-- ese paso, `supabase migration up` no volvería a aplicar la migración.
-- La reaplicación (supabase migration up) y este ciclo se prueban en CI en
-- supabase/tests/phase80_orders_clients_select_active_tenant_ids_cycle.sh.
begin;

set local lock_timeout = '5s';

-- Precondición: el estado migrado existe. Sobre un esquema no migrado el
-- script aborta sin cambios en lugar de tocar políticas.
do $$
begin
  if to_regprocedure('public.active_tenant_ids()') is null then
    raise exception 'SCY-10 rollback precondition: public.active_tenant_ids() does not exist; nothing to roll back';
  end if;
end
$$;

alter policy orders_select_member on public.orders
  using (public.is_tenant_member(tenant_id));

alter policy clients_select_member on public.clients
  using (public.is_tenant_member(tenant_id));

drop function public.active_tenant_ids();

-- Poscondición: políticas restauradas y función ausente.
do $$
declare
  v_table text;
  v_qual text;
begin
  foreach v_table in array array['orders', 'clients'] loop
    select p.qual into v_qual
    from pg_policies p
    where p.schemaname = 'public' and p.tablename = v_table and p.policyname = v_table || '_select_member';
    if coalesce(v_qual, '') not like '%is_tenant_member%' or coalesce(v_qual, '') like '%active_tenant_ids%' then
      raise exception 'SCY-10 rollback postcondition: %_select_member not restored: %', v_table, coalesce(v_qual, '<null>');
    end if;
  end loop;
  if to_regprocedure('public.active_tenant_ids()') is not null then
    raise exception 'SCY-10 rollback postcondition: active_tenant_ids still exists';
  end if;
end
$$;

commit;
