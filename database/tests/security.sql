-- Run after the migrations on a throwaway database:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/tests/security.sql
-- Everything happens in one transaction that is rolled back.
\set QUIET 1
begin;

create function pg_temp.act_as(who uuid) returns void language plpgsql as $$
begin
  perform set_config('role', case when who is null then 'anon' else 'authenticated' end, true);
  perform set_config('request.jwt.claims', case when who is null then '{}' else json_build_object('sub', who)::text end, true);
end $$;
create function pg_temp.server() returns void language plpgsql as $$ begin perform set_config('role', 'none', true); end $$;
-- expects a statement to fail, or to touch no rows
create function pg_temp.blocked(label text, stmt text) returns void language plpgsql as $$
declare n int;
begin
  begin
    execute stmt;
    get diagnostics n = row_count;
  exception when others then
    raise notice 'ok   % (%)', label, sqlerrm; return;
  end;
  if n > 0 then raise exception 'FAIL % was allowed', label; end if;
  raise notice 'ok   % (no rows)', label;
end $$;
create function pg_temp.is(label text, got anyelement, want anyelement) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FAIL %: got %, want %', label, got, want; end if;
  raise notice 'ok   %', label;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@test.ph', '{"full_name":"Ana","role":"admin"}'),
  ('00000000-0000-0000-0000-00000000000b', 'ben@test.ph', '{}'),
  ('00000000-0000-0000-0000-00000000000c', 'boss@test.ph', '{}');
select public.grant_admin('boss@test.ph');
select pg_temp.is('signup metadata cannot grant a role', (select role::text from profiles where email = 'ana@test.ph'), 'customer');

insert into orders (id, user_id, customer_name, customer_email, customer_phone, total, deposit_percent, deposit_due, checkout_key)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Ana', 'ana@test.ph', '09170000000', 24000, 50, 12000, gen_random_uuid());
insert into order_items (id, order_id, snapshot, unit_price, quantity, line_total)
values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '{"name":"x"}', 12000, 2, 24000);
insert into payments (id, order_id, kind, method, provider, amount) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'deposit', 'gcash', 'paymongo', 12000);
insert into saved_designs (user_id, product_id, name, config)
  select '00000000-0000-0000-0000-00000000000a', id, 'mine', '{}' from products limit 1;

-- what the catalogue actually holds, read before dropping to a visitor's rights.
-- Counted rather than written down: the shop adds products and colours, and a test
-- that has to be edited every time one is added is a test people learn to edit.
select set_config('t.products', (select count(*)::text from products where status = 'active'), true);
select set_config('t.hidden', (select id::text from products where status <> 'active' limit 1), true);
select set_config('t.colors', (select count(*)::text from filament_colors), true);

-- visitor
select pg_temp.act_as(null);
select pg_temp.is('visitors see every product on sale', (select count(*)::int from products), current_setting('t.products')::int);
select pg_temp.is('visitors can''t see an archived product', (select count(*)::int from products where id = current_setting('t.hidden')::uuid), 0);
select pg_temp.is('visitors see every colour', (select count(*)::int from filament_colors), current_setting('t.colors')::int);
select pg_temp.blocked('visitor reads orders', 'select * from orders');
select pg_temp.blocked('visitor reads profiles', 'select * from profiles');
select pg_temp.blocked('visitor reads the shop''s wallet numbers', 'select * from payment_wallets');
select pg_temp.blocked('visitor edits a price', 'update products set base_price = 1');

-- another customer
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.is('other customer sees no orders', (select count(*)::int from orders), 0);
select pg_temp.is('other customer sees no items', (select count(*)::int from order_items), 0);
select pg_temp.is('other customer sees no payments', (select count(*)::int from payments), 0);
select pg_temp.is('other customer sees no designs', (select count(*)::int from saved_designs), 0);
select pg_temp.is('other customer sees only own profile', (select count(*)::int from profiles), 1);

-- the owner
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.is('owner sees own order', (select count(*)::int from orders), 1);
select pg_temp.blocked('owner marks payment paid', $q$update payments set status = 'paid'$q$);
select pg_temp.blocked('owner inserts a paid payment', $q$insert into payments (order_id, kind, method, provider, amount, status) values ('10000000-0000-0000-0000-000000000001','full','gcash','manual',24000,'paid')$q$);
select pg_temp.blocked('owner lowers the total', 'update orders set total = 1');
select pg_temp.blocked('owner advances the status', $q$update orders set status = 'ready_for_pickup'$q$);
select pg_temp.blocked('owner creates an order directly', $q$insert into orders (user_id, customer_name, customer_email, customer_phone, total, deposit_percent, deposit_due, checkout_key) values ('00000000-0000-0000-0000-00000000000a','A','a@a.a','09170000000',1,50,1,gen_random_uuid())$q$);
select pg_temp.blocked('owner becomes admin', $q$update profiles set role = 'admin'$q$);
select pg_temp.blocked('owner calls grant_admin', $q$select public.grant_admin('ana@test.ph')$q$);
select pg_temp.blocked('customer edits products', 'update products set base_price = 1');
select pg_temp.blocked('customer changes deposit', 'update payment_settings set deposit_percent = 1');
select pg_temp.is('customer sees where to pay', (select count(*)::int from payment_wallets), 2);
select pg_temp.blocked('customer changes where the money goes', $q$update payment_wallets set account_number = '09999999999'$q$);
select pg_temp.blocked('customer files a proof around the server', $q$insert into payments (order_id, kind, method, provider, amount, proof_path) values ('10000000-0000-0000-0000-000000000001','deposit','gcash','manual',12000,'x')$q$);
select pg_temp.blocked('customer reads audit log', 'select * from admin_audit_logs');
select pg_temp.blocked('customer reads webhook payloads', 'select * from payment_events');
select pg_temp.blocked('customer writes a design for someone else', $q$insert into saved_designs (user_id, product_id, name, config) select '00000000-0000-0000-0000-00000000000b', id, 'x', '{}' from products limit 1$q$);
update profiles set full_name = 'Ana Cruz';
select pg_temp.is('owner can edit own name', (select full_name from profiles), 'Ana Cruz');

-- administrator, through the browser API
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.is('admin sees the order', (select count(*)::int from orders), 1);
select pg_temp.blocked('admin edits prices around the server', 'update products set base_price = 1');

-- server rules
select pg_temp.server();
select pg_temp.blocked('production before deposit', $q$update orders set status = 'in_production'$q$);
update payments set status = 'paid', paid_at = now() where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.is('deposit moves the order on', (select status::text from orders), 'down_payment_received');
select pg_temp.is('balance is recalculated', (select balance from orders), 12000);
select pg_temp.blocked('paid payment set back to failed', $q$update payments set status = 'failed'$q$);
select pg_temp.blocked('payment amount rewritten', 'update payments set amount = 1');
select pg_temp.blocked('payment deleted', 'delete from payments');
select pg_temp.blocked('order total rewritten', 'update orders set total = 1');
select pg_temp.blocked('order snapshot rewritten', $q$update order_items set snapshot = '{"name":"y"}'$q$);
select pg_temp.blocked('order item deleted', 'delete from order_items');
update order_items set models = '{"parts":[]}';
insert into payments (id, order_id, kind, method, provider, amount, proof_path) values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'balance', 'gcash', 'manual', 9000, 'a.webp');
select pg_temp.is('a proof alone pays nothing', (select balance from orders), 12000);
select pg_temp.blocked('second proof while one waits', $q$insert into payments (order_id, kind, method, provider, amount, proof_path) values ('10000000-0000-0000-0000-000000000001','balance','maya','manual',12000,'b.webp')$q$);
select pg_temp.blocked('receipt swapped', $q$update payments set proof_path = 'c.webp' where id = '30000000-0000-0000-0000-000000000002'$q$);
select pg_temp.blocked('claimed amount edited without approval', $q$update payments set amount = 1 where id = '30000000-0000-0000-0000-000000000002'$q$);
update payments set status = 'failed', failure_reason = 'test' where id = '30000000-0000-0000-0000-000000000002';
select pg_temp.is('a rejected proof pays nothing', (select balance from orders), 12000);
select pg_temp.blocked('pickup with a balance owing', $q$update orders set status = 'completed'$q$);
insert into payments (order_id, kind, method, provider, amount, status) values ('10000000-0000-0000-0000-000000000001', 'balance', 'cash', 'manual', 12000, 'paid');
update orders set status = 'completed';
select pg_temp.is('pickup time recorded', (select picked_up_at is not null from orders), true);
select pg_temp.blocked('completed order reopened', $q$update orders set status = 'confirmed'$q$);
select pg_temp.is('history kept every step', (select count(*)::int from order_status_history), 3);
select pg_temp.blocked('fourth settings row', 'insert into payment_settings default values');

rollback;
\echo 'All database security checks passed'
