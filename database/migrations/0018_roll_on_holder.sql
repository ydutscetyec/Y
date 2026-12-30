-- The roll-on holder, hidden until the shop owner sets its price and publishes it in
-- Admin > Products. Run 0017 first, on its own. Safe to run again: an existing product is left alone.
insert into public.product_categories (slug, name, description, sort_order)
values ('roll-on-holders', 'Roll-on Holders', 'A case with your name for a 10 ml roll-on bottle.', 4) on conflict (slug) do nothing;

do $seed$ declare pid uuid; begin
  insert into public.products (slug, category_id, name, short_description, description, generator, base_price, status, production_days_min, production_days_max, max_quantity, presets, price_confirmed, sort_order)
  values ('customized-roll-on-holder', (select id from public.product_categories where slug = 'roll-on-holders'), 'Customized Roll-on Holder', 'A case with your name for your 10 ml Katinko roll-on.', 'Made to the measurements of the Katinko Oil Liniment 10 ml roll-on: 20.3 mm wide and 85.7 mm tall with its lid. Small ribs inside hold the bottle, and the cap comes off when you need it. Choose a heart on top or a simple side tab, and add a flower beside the name. The name is printed into the body in its own color, so it can''t peel off. The bottle is not included.', 'roll-on-holder', 0, 'draft', 3, 5, 15, '[{"text": "Name", "colors": {"body": "pink", "cap": "sakura-pink", "heart": "pink", "letters": "white"}, "accessory": "split-ring"}, {"text": "Lola", "colors": {"body": "purple", "cap": "white", "heart": "purple", "letters": "white"}, "accessory": "split-ring"}, {"text": "Andi", "colors": {"body": "dark-blue", "cap": "light-blue", "heart": "white", "letters": "white"}, "accessory": "split-ring"}]', false, 4)
  on conflict (slug) do nothing returning id into pid;
  if pid is null then return; end if;
  insert into public.product_models (product_id, source_note) values (pid, 'assets/cad/roll-on-holder/core.js at the shop owner''s measurements of the bottle. Not print-tested.');
  insert into public.product_variants (product_id, key, name, scale, sort_order) values (pid, 'standard', 'Standard', null, 1);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'text', 'text', 'Name', '{"min": 1, "max": 12, "default": "Name", "help": "Letters, numbers and spaces. Short names print bigger."}', 1);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'font', 'font', 'Font', '{"choices": ["caveat", "dancing-script", "bebas-neue", "pacifico", "lobster", "lilita-one", "chewy", "bangers", "fredoka-one"], "default": "caveat"}', 2);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'top', 'accessory', 'Top', '{"default": "heart", "choices": [{"key": "heart", "label": "Heart top", "amount": 0}, {"key": "side", "label": "Side tab", "amount": 0}]}', 3);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'flower', 'accessory', 'Flower', '{"default": "flower", "choices": [{"key": "flower", "label": "With a flower", "amount": 0}, {"key": "none", "label": "Name only", "amount": 0}]}', 4);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'body', 'color', 'Body', '{"default": "pink"}', 5);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'cap', 'color', 'Cap', '{"default": "sakura-pink"}', 6);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'heart', 'color', 'Heart', '{"default": "pink"}', 7);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'letters', 'color', 'Letters', '{"default": "white"}', 8);
end $seed$;

-- the same rings as the shop's other products
insert into public.customization_options (product_id, key, kind, label, config, sort_order, is_active)
select h.id, 'accessory', 'accessory', o.label, o.config, 9, true
from public.products h, public.customization_options o join public.products k on k.id = o.product_id
where h.slug = 'customized-roll-on-holder' and k.slug = 'customized-name-keychain' and o.key = 'accessory'
on conflict (product_id, key) do nothing;
