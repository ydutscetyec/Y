-- Name keychain prices by length, from 27 December 2026:
--   1 to 5 characters 35 pesos, 6 to 10 characters 45, 11 to 15 characters 60.
-- The amounts are in centavos, on top of the 35 peso base price. Orders already placed
-- keep the price they were placed at.

update public.customization_options o
set config = jsonb_set(o.config, '{charge}',
  '{"mode": "tiers", "tiers": [{"upTo": 5, "amount": 0}, {"upTo": 10, "amount": 1000}, {"upTo": 15, "amount": 2500}]}'::jsonb)
from public.products p
where o.product_id = p.id and p.slug = 'customized-name-keychain' and o.key = 'text';

update public.products set base_price = 3500, price_confirmed = true where slug = 'customized-name-keychain';
