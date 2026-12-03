-- Local only. ORD-09, ORD-10, ORD-11: global order search, database side.
-- Rollback-only. Mirrors the PostgREST reads of app/api/orders/search/route.ts
-- (imatch = `~*`, the client embed as an EXISTS) under the real RLS policies, as
-- the caller (`authenticated`), to prove: separators and international prefixes in
-- phones, archived orders and deactivated clients are found, nothing of another
-- tenant is returned when the read carries the session tenant, and why that
-- filter is mandatory (RLS alone lets a multi-tenant member read every tenant).
-- The phone patterns below are the output of buildPhonePatterns() in
-- lib/orders/global-search.ts; lib/orders/global-search.test.ts checks they match.
-- A complete Spanish number typed with +34 / 0034 is searched by its national
-- number; a partial number with a prefix is searched as typed (no country-code cuts).
begin;

create function pg_temp.ok(p boolean, label text) returns void language plpgsql as $$
begin
  if p is distinct from true then
    raise exception 'phase79 global search: %', label;
  end if;
end $$;

create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), true);
end $$;

-- Read G: reference/title/client (name, company, contact, email, phone patterns).
-- p_tenant null = the read WITHOUT the session tenant filter (never done by the app).
create function pg_temp.read_g(p_tenant uuid, p_text text, p_phone text[]) returns text[] language sql stable as $$
  select coalesce(array_agg(o.reference order by o.reference), '{}')
  from public.orders o
  left join public.clients c on c.id = o.client_id and c.tenant_id = o.tenant_id
  where (p_tenant is null or o.tenant_id = p_tenant)
    and (
      (p_text is not null and (
        o.reference ~* ('.*' || p_text || '.*') or o.title ~* ('.*' || p_text || '.*')
        or c.name ~* ('.*' || p_text || '.*') or c.company_name ~* ('.*' || p_text || '.*')
        or c.contact_name ~* ('.*' || p_text || '.*') or c.email ~* ('.*' || p_text || '.*')))
      or (p_phone is not null and exists (select 1 from unnest(p_phone) pat where c.phone ~* pat))
    )
$$;

do $$
declare
  u_a uuid := '79000000-0000-4000-8000-000000000001';
  u_b uuid := '79000000-0000-4000-8000-000000000002';
  u_ab uuid := '79000000-0000-4000-8000-000000000003';
  u_inactive uuid := '79000000-0000-4000-8000-000000000004';
  t_a uuid := '79000000-0000-4000-8000-000000000011';
  t_b uuid := '79000000-0000-4000-8000-000000000012';
  s_a uuid := '79000000-0000-4000-8000-000000000021';
  s_b uuid := '79000000-0000-4000-8000-000000000022';
  -- phone patterns from buildPhonePatterns()
  p_national text[] := array['6[^0-9]*0[^0-9]*0[^0-9]*1[^0-9]*2[^0-9]*3[^0-9]*4[^0-9]*5[^0-9]*6'];
  -- +34 600 12 34 56 and (0034) 600.12.34.56: the national number only
  p_plus34 text[] := array['6[^0-9]*0[^0-9]*0[^0-9]*1[^0-9]*2[^0-9]*3[^0-9]*4[^0-9]*5[^0-9]*6'];
  -- +34 600 (partial): the digits as typed, prefix included
  p_partial34 text[] := array['3[^0-9]*4[^0-9]*6[^0-9]*0[^0-9]*0'];
  got text[];
  ref_a1 text; ref_a2 text; ref_a3 text; ref_a4 text; ref_a5 text; ref_a6 text; ref_a7 text; ref_b1 text;
  o_a1 uuid := '79000000-0000-4000-8000-000000000031';
  o_a2 uuid := '79000000-0000-4000-8000-000000000032';
  o_a3 uuid := '79000000-0000-4000-8000-000000000033';
  o_a4 uuid := '79000000-0000-4000-8000-000000000034';
  o_a5 uuid := '79000000-0000-4000-8000-000000000035';
  o_a6 uuid := '79000000-0000-4000-8000-000000000036';
  o_a7 uuid := '79000000-0000-4000-8000-000000000037';
  o_b1 uuid := '79000000-0000-4000-8000-000000000041';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (u_a, 'a@phase79.test', '{}'), (u_b, 'b@phase79.test', '{}'),
    (u_ab, 'ab@phase79.test', '{}'), (u_inactive, 'inactive@phase79.test', '{}');
  insert into public.profiles (id, full_name) values
    (u_a, 'A'), (u_b, 'B'), (u_ab, 'AB'), (u_inactive, 'Inactive');
  insert into public.tenants (id, name, slug, active) values
    (t_a, 'phase79a', 'phase79a', true), (t_b, 'phase79b', 'phase79b', true);
  insert into public.memberships (tenant_id, user_id, role, active) values
    (t_a, u_a, 'owner', true), (t_b, u_b, 'owner', true),
    (t_a, u_ab, 'staff', true), (t_b, u_ab, 'viewer', true),
    (t_a, u_inactive, 'owner', true), (t_b, u_inactive, 'owner', false);
  insert into public.order_statuses (id, tenant_id, name, code, active, sort_order, is_initial, is_ready, is_closed, is_cancelled) values
    (s_a, t_a, 'Recibido', 'received', true, 1, true, false, false, false),
    (s_b, t_b, 'Recibido', 'received', true, 1, true, false, false, false);

  -- Tenant A: five clients with different phone spellings, one deactivated.
  perform pg_temp.as_user(u_a);
  insert into public.clients (id, tenant_id, name, company_name, contact_name, email, phone, active) values
    ('79000000-0000-4000-8000-000000000051', t_a, 'Ana Folio', 'Folio SL', 'Ana', 'ana.folio@example.test', '600 12 34 56', true),
    ('79000000-0000-4000-8000-000000000052', t_a, 'Beto Prefijo', null, null, 'beto@example.test', '+34 600-123-456', true),
    ('79000000-0000-4000-8000-000000000053', t_a, 'Carla Cero', null, null, null, '0034 600123456', true),
    ('79000000-0000-4000-8000-000000000054', t_a, 'Dani Otro', null, null, null, '+351 912 345 678', true),
    ('79000000-0000-4000-8000-000000000055', t_a, 'Eva Baja', null, null, 'eva.baja@example.test', '611 22 33 44', false),
    ('79000000-0000-4000-8000-000000000056', t_a, 'Fran Setecientos', null, null, null, '700 12 34 56', true);
  insert into public.orders (id, tenant_id, title, status_id, client_id, created_by) values
    (o_a1, t_a, 'Trabajo uno', s_a, '79000000-0000-4000-8000-000000000051', u_a),
    (o_a2, t_a, 'Trabajo dos', s_a, '79000000-0000-4000-8000-000000000052', u_a),
    (o_a3, t_a, 'Trabajo tres', s_a, '79000000-0000-4000-8000-000000000053', u_a),
    (o_a4, t_a, 'Trabajo cuatro', s_a, '79000000-0000-4000-8000-000000000054', u_a),
    (o_a5, t_a, 'Trabajo cinco', s_a, '79000000-0000-4000-8000-000000000055', u_a),
    (o_a6, t_a, 'Trabajo archivado', s_a, null, u_a),
    (o_a7, t_a, 'Trabajo seis', s_a, '79000000-0000-4000-8000-000000000056', u_a);

  -- Tenant B: same phone as Beto, a reference-like title, one order.
  perform pg_temp.as_user(u_b);
  insert into public.clients (id, tenant_id, name, email, phone, active) values
    ('79000000-0000-4000-8000-000000000061', t_b, 'Ana Ajena', 'ana.ajena@example.test', '600 12 34 56', true);
  insert into public.orders (id, tenant_id, title, status_id, client_id, created_by) values
    (o_b1, t_b, 'Trabajo ajeno', s_b, '79000000-0000-4000-8000-000000000061', u_b);

  -- Archive one order of A (ORD-09: archived orders are searchable).
  perform pg_temp.as_user(u_a);
  update public.orders set archived_at = now() where id = o_a6;
  perform set_config('request.jwt.claim.role', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  select reference into ref_a1 from public.orders where id = o_a1;
  select reference into ref_a2 from public.orders where id = o_a2;
  select reference into ref_a3 from public.orders where id = o_a3;
  select reference into ref_a4 from public.orders where id = o_a4;
  select reference into ref_a5 from public.orders where id = o_a5;
  select reference into ref_a6 from public.orders where id = o_a6;
  select reference into ref_a7 from public.orders where id = o_a7;
  select reference into ref_b1 from public.orders where id = o_b1;

  ------------------------------------------------------------------
  -- ORD-09: regex semantics of the patterns the route builds
  ------------------------------------------------------------------
  perform pg_temp.ok('600-123-456' ~* p_national[1], 'T1 matches separators');
  perform pg_temp.ok('600 12 34 56' ~* p_national[1], 'T1 matches the typed spacing');
  perform pg_temp.ok(not ('6001234' ~* p_national[1]), 'T1 does not match a shorter number');
  perform pg_temp.ok(exists (select 1 from unnest(p_plus34) p where '600 12 34 56' ~* p), '+34 query finds a stored national number');
  perform pg_temp.ok(exists (select 1 from unnest(p_plus34) p where '+34600123456' ~* p), '+34 query finds the glued number');
  perform pg_temp.ok(exists (select 1 from unnest(p_plus34) p where '0034 600 12 34 56' ~* p), '+34 query finds a 0034 number');
  perform pg_temp.ok(exists (select 1 from unnest(p_plus34) p where '+34 600-123-456' ~* p), '+34 query finds a +34 number');
  -- The old country-code cuts (1 to 3 digits) produced `00123456`, which matches another Spanish number.
  perform pg_temp.ok(not exists (select 1 from unnest(p_plus34) p where '700 12 34 56' ~* p), '+34 600 12 34 56 does not find 700 12 34 56');
  perform pg_temp.ok(not exists (select 1 from unnest(p_plus34) p where '+34 700 12 34 56' ~* p), '+34 600 12 34 56 does not find +34 700 12 34 56');
  perform pg_temp.ok(not exists (select 1 from unnest(p_plus34) p where '0034 700 12 34 56' ~* p), '+34 600 12 34 56 does not find 0034 700 12 34 56');
  perform pg_temp.ok('00123456' ~* '0[^0-9]*0[^0-9]*1[^0-9]*2[^0-9]*3[^0-9]*4[^0-9]*5[^0-9]*6' and '700 12 34 56' ~* '0[^0-9]*0[^0-9]*1[^0-9]*2[^0-9]*3[^0-9]*4[^0-9]*5[^0-9]*6', 'the dropped cut was the false positive');
  -- Partial number with prefix: as typed, so only phones stored with that prefix.
  perform pg_temp.ok(exists (select 1 from unnest(p_partial34) p where '+34 600-123-456' ~* p) and exists (select 1 from unnest(p_partial34) p where '0034 600123456' ~* p), '+34 600 finds phones stored with a prefix');
  perform pg_temp.ok(not exists (select 1 from unnest(p_partial34) p where '600 12 34 56' ~* p), '+34 600 does not find a phone stored without prefix');
  -- References are PREFIX-NNNN: a digit-only query never equals one (two reads are enough).
  perform pg_temp.ok(ref_a1 ~ '^[A-Z0-9]+-[0-9]{4,}$' and ref_a2 ~ '^[A-Z0-9]+-[0-9]{4,}$' and ref_a3 ~ '^[A-Z0-9]+-[0-9]{4,}$'
    and ref_a4 ~ '^[A-Z0-9]+-[0-9]{4,}$' and ref_a5 ~ '^[A-Z0-9]+-[0-9]{4,}$' and ref_a6 ~ '^[A-Z0-9]+-[0-9]{4,}$'
    and ref_a7 ~ '^[A-Z0-9]+-[0-9]{4,}$' and ref_b1 ~ '^[A-Z0-9]+-[0-9]{4,}$', 'references generated by the trigger are PREFIX-NNNN');
  perform pg_temp.ok(not (ref_a1 ~* '^217$') and not (ref_a1 ~* '^0217$'), 'a digit-only text never equals a reference');
  -- ORD-10: reference number regexes.
  perform pg_temp.ok('SUR4-0217' ~* '-0*217$', 'number 217 finds SUR4-0217');
  perform pg_temp.ok('SUR4-217' ~* '-0*217$', 'number 217 finds SUR4-217');
  perform pg_temp.ok(not ('SUR4-10217' ~* '-0*217$'), 'number 217 does not find SUR4-10217');
  perform pg_temp.ok('sur4-0217' ~* '^SUR4-0217$', 'equal reference ignores case');
  perform pg_temp.ok(not ('SUR4-02170' ~* '^SUR4-0217$'), 'equal reference is the whole value');
  -- ORD-09: typed text is literal (escaped as the app does).
  perform pg_temp.ok('100%_off' ~* '.*100%_off.*', 'percent and underscore are literal');
  perform pg_temp.ok(not ('100XYoff' ~* '.*100%_off.*'), 'percent is not a wildcard');
  perform pg_temp.ok('code a*b ok' ~* '.*a\*b.*' and not ('code axb ok' ~* '.*a\*b.*'), 'star is literal when escaped');
  perform pg_temp.ok('X).or(tenant_id.neq.0)' ~* '.*X\)\.or\(tenant_id\.neq\.0\).*', 'injection text is literal');

  ------------------------------------------------------------------
  -- ORD-09 under RLS, as the caller of tenant A
  ------------------------------------------------------------------
  perform pg_temp.as_user(u_a);
  set local role authenticated;

  got := pg_temp.read_g(t_a, null, p_national);
  perform pg_temp.ok(got = array(select unnest(array[ref_a1, ref_a2, ref_a3]) order by 1), 'Teléfono con separadores y prefijos guardados (+34, 0034): ' || got::text);
  got := pg_temp.read_g(t_a, null, p_plus34);
  perform pg_temp.ok(got = array(select unnest(array[ref_a1, ref_a2, ref_a3]) order by 1), 'Prefijo internacional en la consulta y 00 guardado: ' || got::text);
  perform pg_temp.ok(not (ref_b1 = any(got)), 'the phone of tenant B is not returned');
  got := pg_temp.read_g(t_a, '(0034)\s*600', null);
  perform pg_temp.ok(array_length(got, 1) is null, 'text search does not use phones');

  -- The app role cannot rewrite a reference, so the PREFIX-NNNN format holds from the application.
  declare
    v_blocked boolean := false;
  begin
    begin
      update public.orders set reference = '500' where id = o_a1;
    exception when others then
      v_blocked := true;
    end;
    perform pg_temp.ok(v_blocked or not exists (select 1 from public.orders where id = o_a1 and reference = '500'), 'orders.reference is not writable by the app role');
  end;

  got := pg_temp.read_g(t_a, 'folio', null);
  perform pg_temp.ok(got = array[ref_a1], 'name/company/contact/email fragment: ' || got::text);
  got := pg_temp.read_g(t_a, 'ana\.folio@', null);
  perform pg_temp.ok(got = array[ref_a1], 'Email parcial: ' || got::text);
  got := pg_temp.read_g(t_a, 'eva baja', null);
  perform pg_temp.ok(got = array[ref_a5], 'Cliente dado de baja: ' || got::text);
  got := pg_temp.read_g(t_a, 'eva\.baja@', null);
  perform pg_temp.ok(got = array[ref_a5], 'inactive client found by email');
  got := pg_temp.read_g(t_a, 'archivado', null);
  perform pg_temp.ok(got = array[ref_a6], 'Pedido archivado: ' || got::text);

  ------------------------------------------------------------------
  -- ORD-11: isolation
  ------------------------------------------------------------------
  -- A sees nothing of B, by reference, by title, by client or by phone.
  got := pg_temp.read_g(t_a, ref_b1, null);
  perform pg_temp.ok(got = '{}', 'Referencia de otro tenant: ' || got::text);
  got := pg_temp.read_g(t_a, 'ajeno', null);
  perform pg_temp.ok(got = '{}', 'title of another tenant');
  got := pg_temp.read_g(t_a, 'ana ajena', null);
  perform pg_temp.ok(got = '{}', 'client of another tenant');
  got := pg_temp.read_g(t_a, null, p_national);
  perform pg_temp.ok(not (ref_b1 = any(got)), 'Teléfono de un cliente ajeno: ' || got::text);
  -- Even with no tenant filter, RLS alone isolates a single-tenant member.
  got := pg_temp.read_g(null, 'ajeno', null);
  perform pg_temp.ok(got = '{}', 'RLS alone hides tenant B from a member of A only');
  reset role;

  -- Member of A and B, session tenant A: every read carries tenant A.
  perform pg_temp.as_user(u_ab);
  set local role authenticated;
  got := pg_temp.read_g(t_a, ref_b1, null);
  perform pg_temp.ok(got = '{}', 'Miembro de dos tenants: reference of B with session A: ' || got::text);
  got := pg_temp.read_g(t_a, null, p_national);
  perform pg_temp.ok(not (ref_b1 = any(got)) and got @> array[ref_a1], 'Miembro de dos tenants: phone of B with session A: ' || got::text);
  -- ...and that filter is what keeps it so: RLS lets this member read both tenants.
  got := pg_temp.read_g(null, 'ajeno', null);
  perform pg_temp.ok(got = array[ref_b1], 'without the tenant filter a two-tenant member would read B (why the filter is mandatory): ' || got::text);
  got := pg_temp.read_g(t_b, null, p_national);
  perform pg_temp.ok(got = array[ref_b1], 'session B returns only B');
  reset role;

  -- Inactive membership in B: nothing of B even without the tenant filter.
  perform pg_temp.as_user(u_inactive);
  set local role authenticated;
  got := pg_temp.read_g(t_b, null, p_national);
  perform pg_temp.ok(got = '{}', 'Teléfono de un cliente ajeno con membresía inactiva: ' || got::text);
  got := pg_temp.read_g(null, 'ajeno', null);
  perform pg_temp.ok(got = '{}', 'inactive membership reads nothing of B');
  got := pg_temp.read_g(t_a, 'trabajo', null);
  perform pg_temp.ok(cardinality(got) = 7, 'but the active membership in A works');
  reset role;

  -- No session: nothing.
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  begin
    got := pg_temp.read_g(t_a, 'trabajo', null);
    perform pg_temp.ok(coalesce(cardinality(got), 0) = 0, 'anon reads nothing');
  exception when insufficient_privilege then
    null; -- also correct: anon has no access to orders
  end;
  reset role;

  -- The five roles of membership read the orders of their tenant.
  perform pg_temp.as_user(u_ab);
  set local role authenticated;
  perform pg_temp.ok(cardinality(pg_temp.read_g(t_a, 'trabajo', null)) = 7, 'staff reads');
  perform pg_temp.ok(cardinality(pg_temp.read_g(t_b, 'trabajo', null)) = 1, 'viewer reads');
  reset role;

  raise notice 'phase79 orders global search PASS';
end $$;

rollback;
