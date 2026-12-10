-- :n pedidos por tenant, :k tenants (el usuario de prueba solo es miembro activo del primero)
truncate public.orders, public.clients, public.memberships, public.tenants;
insert into public.tenants(id, slug) select ('00000000-0000-0000-0000-00000000000' || g)::uuid, 't' || g from generate_series(1, :k) g;
insert into public.memberships(tenant_id, user_id) values ('00000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
create temp table words as select * from unnest(array['garcia','lopez','martinez','sanchez','perez','gomez','ruiz','diaz','moreno','alvarez','romero','navarro','torres','dominguez','vazquez','ramos','gil','serrano','blanco','molina','suarez','ortega','delgado','castro','marin','rubio','sanz','nuñez','iglesias','medina']) with ordinality as w(word, i);
create temp table jobs as select * from unnest(array['tarjetas','flyers','vinilo','calendario','agenda','carpeta','cuaderno','sello','pegatinas','impresion','encuadernacion','metacrilato','lonas','rotulo','diptico','triptico','cartel','poster','banner','talonario']) with ordinality as j(job, i);
insert into public.clients(tenant_id, name, company_name, contact_name, email, phone, notes)
select ('00000000-0000-0000-0000-00000000000' || t)::uuid,
  (select word from words where i = 1 + (g * 7 + t) % 30) || ' ' || (select word from words where i = 1 + (g * 13) % 30) || ' ' || g,
  case when g % 3 = 0 then 'Empresa ' || (select word from words where i = 1 + (g * 5) % 30) || ' ' || g end,
  'Contacto ' || (select word from words where i = 1 + (g * 11) % 30),
  'cliente' || g || '@ejemplo' || t || '.test',
  '6' || lpad(((g * 7919 + t * 104729) % 100000000)::text, 8, '0'),
  repeat('nota ', 20)
from generate_series(1, :k) t, generate_series(1, (:n * 9 / 10)) g;
-- cliente raro en el tenant 1
update public.clients set name = 'Zxqv Rarisimo 1' where tenant_id = '00000000-0000-0000-0000-000000000001' and name like '% 1' and id = (select id from public.clients where tenant_id='00000000-0000-0000-0000-000000000001' order by id limit 1);
create temp table c1 as select tenant_id, id, row_number() over (partition by tenant_id order by id) rn from public.clients;
create index on c1(tenant_id, rn); analyze c1;
insert into public.orders(tenant_id, reference, title, description, client_id, status_id, due_at, notes, created_at)
select ('00000000-0000-0000-0000-00000000000' || t)::uuid, 'T' || t || '-' || lpad(g::text, 6, '0'),
  (select job from jobs where i = 1 + (g * 3 + t) % 20) || ' ' || (select word from words where i = 1 + (g * 17) % 30) || ' ' || g,
  repeat('descripcion del pedido ', 12),
  (select id from c1 where c1.tenant_id = ('00000000-0000-0000-0000-00000000000' || t)::uuid and rn = 1 + (g % (:n * 9 / 10))),
  gen_random_uuid(),
  case when g % 11 = 0 then null else now() + make_interval(mins => (g * 37 % 100000) - 50000) end,
  repeat('nota interna ', 8),
  now() - make_interval(mins => g)
from generate_series(1, :k) t, generate_series(1, :n) g;
vacuum analyze public.orders, public.clients, public.memberships, public.tenants;
select (select count(*) from public.orders) orders, (select count(*) from public.clients) clients,
  pg_size_pretty(pg_total_relation_size('public.orders')) orders_size, pg_size_pretty(pg_total_relation_size('public.clients')) clients_size;
