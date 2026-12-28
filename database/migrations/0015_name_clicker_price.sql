-- Name clickers from 28 December 2026: 40 pesos for the first key, as before, and 30 pesos
-- for each key after it (35 until now). The amount is in centavos. Orders already placed
-- keep the price they were placed at.

update public.customization_options o
set config = jsonb_set(o.config, '{charge}', '{"mode": "perCharacter", "included": 1, "amount": 3000}'::jsonb)
from public.products p
where o.product_id = p.id and p.slug = 'customized-name-clicker' and o.key = 'text';

update public.products set base_price = 4000, price_confirmed = true where slug = 'customized-name-clicker';
