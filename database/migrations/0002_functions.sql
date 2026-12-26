-- Invariants the application cannot bypass, whoever is connected.

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['profiles','products','product_models','filament_colors','orders','payments',
                           'payment_settings','pickup_settings','site_settings','carts'] loop
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- A profile for every account. The role always starts as customer: signup metadata is
-- written by the user, so it is never trusted for anything but a display name.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (new.id, coalesce(new.email, ''),
          left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
          left(coalesce(new.raw_user_meta_data ->> 'phone', ''), 30))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.sync_user_email() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;
create trigger on_auth_user_email after update of email on auth.users for each row execute function public.sync_user_email();

create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin')
$$;

-- Run from the Supabase SQL editor: select public.grant_admin('you@example.com');
create function public.grant_admin(target_email text) returns text language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.profiles set role = 'admin' where lower(email) = lower(target_email);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No account uses %. Register on the site first.', target_email; end if;
  insert into public.admin_audit_logs (action, entity, entity_id) values ('grant_admin', 'profiles', target_email);
  return target_email || ' is now an administrator';
end $$;

-- ---------------------------------------------------------------- orders

create function public.guard_order() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.total, new.deposit_percent, new.deposit_due, new.user_id, new.order_number, new.checkout_key)
     is distinct from (old.total, old.deposit_percent, old.deposit_due, old.user_id, old.order_number, old.checkout_key) then
    raise exception 'Order amounts and ownership cannot be changed after checkout';
  end if;
  if old.status in ('completed', 'cancelled') and new.status is distinct from old.status then
    raise exception 'This order is already %', old.status;
  end if;
  if new.status = 'completed' and new.status is distinct from old.status then
    if new.amount_paid < new.total then raise exception 'The balance must be paid before pickup'; end if;
    new.picked_up_at := coalesce(new.picked_up_at, now());
  end if;
  if new.status in ('down_payment_received', 'confirmed', 'in_production', 'ready_for_pickup')
     and new.status is distinct from old.status and new.amount_paid < new.deposit_due then
    raise exception 'The down payment has not been received';
  end if;
  return new;
end $$;
create trigger guard before update on public.orders for each row execute function public.guard_order();

create function public.log_order_status() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.order_status_history (order_id, from_status, to_status, note, actor_id)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status,
            coalesce(current_setting('app.note', true), ''),
            nullif(current_setting('app.actor', true), '')::uuid);
  end if;
  return null;
end $$;
create trigger log_status after insert or update of status on public.orders for each row execute function public.log_order_status();

create function public.guard_order_item() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Order items are permanent records'; end if;
  if (new.order_id, new.snapshot, new.unit_price, new.quantity, new.line_total, new.position)
     is distinct from (old.order_id, old.snapshot, old.unit_price, old.quantity, old.line_total, old.position) then
    raise exception 'Order items cannot be changed after checkout';
  end if;
  return new;
end $$;
create trigger guard before update or delete on public.order_items for each row execute function public.guard_order_item();

-- ---------------------------------------------------------------- payments

create function public.guard_payment() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Payments are permanent records'; end if;
  if (new.order_id, new.amount, new.provider) is distinct from (old.order_id, old.amount, old.provider) then
    raise exception 'A payment record cannot be rewritten';
  end if;
  if old.status = 'paid' and new.status not in ('paid', 'refunded') then
    raise exception 'A paid payment can only be refunded';
  end if;
  if old.status = 'refunded' and new.status <> 'refunded' then
    raise exception 'This payment was refunded';
  end if;
  return new;
end $$;
create trigger guard before update or delete on public.payments for each row execute function public.guard_payment();

-- orders.amount_paid is always the sum of paid payments, never typed in by hand
create function public.apply_payment() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.orders o
     set amount_paid = (select coalesce(sum(amount), 0) from public.payments p where p.order_id = o.id and p.status = 'paid')
   where o.id = new.order_id;
  update public.orders set status = 'down_payment_received'
   where id = new.order_id and status = 'pending_payment' and amount_paid >= deposit_due;
  return null;
end $$;
create trigger apply after insert or update of status on public.payments for each row execute function public.apply_payment();

revoke all on function public.grant_admin(text), public.handle_new_user(), public.sync_user_email(),
  public.log_order_status(), public.apply_payment() from public, anon, authenticated;
