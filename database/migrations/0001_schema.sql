-- Y Technologies schema. Money is integer centavos everywhere.
create extension if not exists pgcrypto;

create type public.user_role as enum ('customer', 'admin');
create type public.product_status as enum ('draft', 'active', 'archived');
-- 'preset' is a bought-in design: a fixed shape printed from the designer's own plate.
-- It is listed here for new databases. Databases created before it existed get it from
-- 0007, which is a no-op here. Both paths must stay in step; see 0007 for why.
create type public.generator_key as enum ('name-keychain', 'clicker', 'name-clicker', 'preset', 'roll-on-holder');
create type public.option_kind as enum ('text', 'font', 'color', 'accessory');
create type public.order_status as enum
  ('pending_payment', 'down_payment_received', 'confirmed', 'in_production', 'ready_for_pickup', 'completed', 'cancelled');
create type public.payment_status as enum ('pending', 'paid', 'failed', 'expired', 'refunded');
create type public.payment_kind as enum ('deposit', 'balance', 'full');
create type public.payment_method as enum ('gcash', 'maya', 'cash');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '' check (length(full_name) <= 120),
  phone text not null default '' check (length(phone) <= 30),
  role public.user_role not null default 'customer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,60}$'),
  name text not null check (length(name) between 1 and 80),
  description text not null default '',
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,80}$'),
  category_id uuid not null references public.product_categories (id) on delete restrict,
  name text not null check (length(name) between 1 and 120),
  short_description text not null default '',
  description text not null default '',
  generator public.generator_key not null,
  base_price int not null check (base_price >= 0),
  price_confirmed boolean not null default false,
  status public.product_status not null default 'draft',
  is_available boolean not null default true,
  production_days_min int not null default 3 check (production_days_min >= 0),
  production_days_max int not null default 5,
  max_quantity int not null default 10 check (max_quantity between 1 and 500),
  images jsonb not null default '[]' check (jsonb_typeof(images) = 'array'),
  presets jsonb not null default '[]' check (jsonb_typeof(presets) = 'array'),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (production_days_max >= production_days_min)
);
create index products_category_idx on public.products (category_id);
create index products_storefront_idx on public.products (status, sort_order);
comment on column public.products.price_confirmed is
  'False until an administrator saves the price. Live payments refuse unconfirmed prices.';

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9-]{1,40}$'),
  name text not null,
  price_delta int not null default 0,
  scale numeric(4, 2) check (scale between 1.0 and 2.5),
  sort_order int not null default 0,
  is_active boolean not null default true,
  unique (product_id, key)
);

create table public.product_models (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null unique references public.products (id) on delete cascade,
  source_note text not null default '',
  print_verified boolean not null default false,
  reference_path text,
  updated_at timestamptz not null default now()
);
comment on column public.product_models.print_verified is 'Set once a real print of this geometry has been checked.';

create table public.filament_colors (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,40}$'),
  name text not null check (length(name) between 1 and 40),
  hex text not null check (hex ~ '^#[0-9A-Fa-f]{6}$'),
  is_available boolean not null default true,
  is_calibrated boolean not null default false,
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);

create table public.customization_options (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9-]{1,40}$'),
  kind public.option_kind not null,
  label text not null,
  config jsonb not null default '{}' check (jsonb_typeof(config) = 'object'),
  sort_order int not null default 0,
  is_active boolean not null default true,
  unique (product_id, key)
);

create table public.saved_designs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  variant_key text,
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  created_at timestamptz not null default now()
);
create index saved_designs_user_idx on public.saved_designs (user_id, created_at desc);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now()
);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  variant_key text,
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  -- identifies a configuration: the same design merges, a different one stays separate
  line_key text not null,
  quantity int not null check (quantity between 1 and 500),
  created_at timestamptz not null default now(),
  unique (cart_id, line_key)
);

create sequence public.order_number_seq start 1001;
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique
    default 'YT-' || to_char(now() at time zone 'Asia/Manila', 'YYMMDD') || '-' || nextval('public.order_number_seq'),
  user_id uuid not null references public.profiles (id) on delete restrict,
  status public.order_status not null default 'pending_payment',
  customer_name text not null check (length(customer_name) between 1 and 120),
  customer_email text not null,
  customer_phone text not null check (length(customer_phone) between 7 and 30),
  notes text not null default '' check (length(notes) <= 1000),
  total int not null check (total > 0),
  deposit_percent numeric(5, 2) not null check (deposit_percent > 0 and deposit_percent <= 100),
  deposit_due int not null check (deposit_due > 0),
  amount_paid int not null default 0 check (amount_paid >= 0),
  balance int generated always as (total - amount_paid) stored,
  checkout_key uuid not null,
  picked_up_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (deposit_due <= total),
  unique (user_id, checkout_key)
);
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  product_id uuid references public.products (id) on delete set null,
  -- product name, design, color names and hex, price breakdown: as they were when ordered
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  unit_price int not null check (unit_price >= 0),
  quantity int not null check (quantity > 0),
  line_total int not null,
  models jsonb,
  models_generated_at timestamptz,
  position int not null default 0,
  check (line_total = unit_price * quantity)
);
create index order_items_order_idx on public.order_items (order_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  kind public.payment_kind not null,
  method public.payment_method not null,
  provider text not null check (provider in ('paymongo', 'manual')),
  amount int not null check (amount > 0),
  status public.payment_status not null default 'pending',
  checkout_session_id text unique,
  checkout_url text,
  provider_payment_id text unique,
  reference text not null default '',
  recorded_by uuid references public.profiles (id) on delete set null,
  failure_reason text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on public.payments (order_id, created_at desc);
create index payments_status_idx on public.payments (status, created_at desc);
-- one open online payment per order, even if two tabs press "Pay" together
create unique index payments_one_open_idx on public.payments (order_id) where status = 'pending' and provider = 'paymongo';

-- Every webhook delivery we accepted. The primary key makes redeliveries harmless.
create table public.payment_events (
  id text primary key,
  type text not null,
  payload jsonb not null,
  outcome text not null default '',
  received_at timestamptz not null default now()
);

create table public.payment_settings (
  id boolean primary key default true check (id),
  deposit_percent numeric(5, 2) not null default 50 check (deposit_percent > 0 and deposit_percent <= 100),
  gcash_enabled boolean not null default true,
  maya_enabled boolean not null default true,
  allow_full_payment boolean not null default true,
  minimum_online_amount int not null default 100 check (minimum_online_amount >= 100),
  -- deposits handed over in person and recorded by an administrator; off unless switched on
  in_person_enabled boolean not null default false,
  in_person_instructions text not null default '',
  updated_at timestamptz not null default now()
);

create table public.pickup_settings (
  id boolean primary key default true check (id),
  location_name text not null default '',
  address text not null default '',
  instructions text not null default '',
  hours jsonb not null default '[]',
  updated_at timestamptz not null default now()
);

create table public.site_settings (
  id boolean primary key default true check (id),
  announcement text not null default '',
  announcement_enabled boolean not null default true,
  support_email text not null default '',
  support_phone text not null default '',
  facebook_url text not null default '',
  instagram_url text not null default '',
  tiktok_url text not null default '',
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  order_id uuid references public.orders (id) on delete cascade,
  title text not null,
  body text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  note text not null default '',
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

create table public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text not null default '',
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
