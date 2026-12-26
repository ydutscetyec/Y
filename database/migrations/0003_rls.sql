-- Row level security. Browsers may read the catalogue and their own records.
-- Orders, payments and all administration are written only by the server.

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on sequence public.order_number_seq from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------- catalogue
grant select on public.product_categories, public.products, public.product_variants, public.filament_colors,
  public.customization_options, public.payment_settings, public.pickup_settings, public.site_settings to anon, authenticated;

create policy "active categories are public" on public.product_categories for select using (is_active or public.is_admin());
create policy "active products are public" on public.products for select using (status = 'active' or public.is_admin());
create policy "variants of active products are public" on public.product_variants for select
  using (public.is_admin() or (is_active and exists (select 1 from public.products p where p.id = product_id and p.status = 'active')));
create policy "options of active products are public" on public.customization_options for select
  using (public.is_admin() or (is_active and exists (select 1 from public.products p where p.id = product_id and p.status = 'active')));
create policy "colours are public" on public.filament_colors for select using (true);
create policy "deposit terms are public" on public.payment_settings for select using (true);
create policy "pickup details are public" on public.pickup_settings for select using (true);
create policy "site details are public" on public.site_settings for select using (true);

-- ---------------------------------------------------------------- customers
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated; -- never role or email
create policy "read own profile" on public.profiles for select to authenticated using (id = (select auth.uid()) or public.is_admin());
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select, insert, update, delete on public.saved_designs, public.carts, public.cart_items to authenticated;
create policy "own designs" on public.saved_designs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own cart" on public.carts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own cart items" on public.cart_items for all to authenticated
  using (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = (select auth.uid())))
  with check (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = (select auth.uid())));

grant select on public.orders, public.order_items, public.payments, public.order_status_history to authenticated;
create policy "own orders" on public.orders for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "own order items" on public.order_items for select to authenticated
  using (public.is_admin() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy "own payments" on public.payments for select to authenticated
  using (public.is_admin() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy "own order history" on public.order_status_history for select to authenticated
  using (public.is_admin() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));

grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy "own notifications" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "mark own notifications read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- administrators (read only here)
grant select on public.product_models, public.admin_audit_logs to authenticated;
create policy "admins read models" on public.product_models for select to authenticated using (public.is_admin());
create policy "admins read audit log" on public.admin_audit_logs for select to authenticated using (public.is_admin());
-- payment_events has no policy and no grant: only the server can see raw webhooks
