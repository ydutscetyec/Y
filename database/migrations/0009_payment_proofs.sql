-- Paying by GCash or Maya transfer with an uploaded receipt, for a shop without a payment
-- processor. A proof is a pending 'manual' payment with a picture; an administrator turns
-- it into a paid one after seeing the money arrive. Nothing here marks itself as paid.
--
-- Safe to run more than once, so it can also be pasted into the Supabase SQL editor.

-- Where customers send the money. Its own table, because payment_settings can be read by
-- anyone and a mobile number shouldn't be.
create table if not exists public.payment_wallets (
  method public.payment_method primary key check (method in ('gcash', 'maya')),
  account_name text not null default '',
  account_number text not null default '',
  qr_url text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.payment_wallets (method) values ('gcash'), ('maya') on conflict (method) do nothing;
alter table public.payment_wallets enable row level security;
revoke all on public.payment_wallets from anon, authenticated;
grant select on public.payment_wallets to authenticated;
drop policy if exists "customers see where to pay" on public.payment_wallets;
create policy "customers see where to pay" on public.payment_wallets for select to authenticated using (true);

-- The receipt's path in the private payment-proofs bucket.
alter table public.payments add column if not exists proof_path text;
-- one proof waiting per order, even if the button is pressed twice
create unique index if not exists payments_one_proof_idx on public.payments (order_id) where status = 'pending' and provider = 'manual';

create or replace function public.guard_payment() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Payments are permanent records'; end if;
  if (new.order_id, new.provider, new.proof_path) is distinct from (old.order_id, old.provider, old.proof_path) then
    raise exception 'A payment record cannot be rewritten';
  end if;
  -- a proof says what the customer claims; approving it records what actually arrived
  if new.amount is distinct from old.amount
     and not (old.provider = 'manual' and old.status = 'pending' and new.status = 'paid') then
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

-- Private: receipts show names and numbers. The server hands them out after checking who asks.
do $$ begin
  if to_regclass('storage.buckets') is null then
    raise notice 'No storage schema here (plain PostgreSQL). Skipping the bucket.';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
  on conflict (id) do nothing;
end $$;
