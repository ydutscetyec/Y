-- The rings the shop stocks. Ball chains and swivel clips cost 5 pesos extra (500 centavos)
-- and come in black only for now; the shop adds the other colors itself in
-- Admin > Products > a product > Options > Keychain ring.
-- The photos ship with the site (frontend/public/renders/rings), so deploy the site first.
-- Running this again puts this list back, over any change made in the admin.

insert into public.customization_options (product_id, key, kind, label, config, sort_order, is_active)
select id, 'accessory', 'accessory', 'Keychain ring', '{"default": "silver-chain", "choices": [
  {"key": "silver-chain", "label": "Silver ring with chain", "amount": 0, "image": "/renders/rings/silver-chain.webp"},
  {"key": "gold-chain", "label": "Gold ring with chain", "amount": 0, "image": "/renders/rings/gold-chain.webp"},
  {"key": "ball-black", "group": "Ball chain", "label": "Ball chain, Black", "amount": 500, "image": "/renders/rings/ball-black.webp"},
  {"key": "clip-black", "group": "Swivel clip", "label": "Swivel clip, Black", "amount": 500, "image": "/renders/rings/clip-black.webp"},
  {"key": "none", "label": "No ring", "amount": 0}
]}'::jsonb, 5, true
from public.products where generator <> 'preset' and status <> 'archived'
on conflict (product_id, key) do update set label = excluded.label, config = excluded.config, is_active = true;
