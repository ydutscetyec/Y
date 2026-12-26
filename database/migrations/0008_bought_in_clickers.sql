-- The bought-in clicker designs, read from the plates in assets/clickers on 27 December
-- 2026 with scripts/import_clickers.py. The .3mf files stay out of git; the site never
-- serves them. A customer sees a render and receives a printed object.
--
-- Prices are placeholders, set in proportion to material volume and left unconfirmed, so
-- Admin > Products shows "Not confirmed" and live payments refuse them until the shop
-- saves a real price. The products go straight to 'active' so they can be seen on the
-- shop; the unconfirmed price is what guards the money, not the status.
--
-- Commercial use of all six was confirmed by the shop on 27 December 2026. Where a file's
-- own metadata says something different, or says nothing, source_note records both.

-- The two coffee cup plates are one product. Same body, same supports, same 6.3 cm3,
-- 22 mm tall: the only difference is whether the cup has a face.
do $seed$ declare pid uuid; begin
  insert into public.products (slug, category_id, name, short_description, description, generator, base_price, status, production_days_min, production_days_max, max_quantity, presets, price_confirmed, sort_order)
  values ('coffee-cups-clicker', (select id from public.product_categories where slug = 'clickers'), 'Cute Coffee Cups Clicker', 'A little stack of coffee cups that clicks.', 'A bought-in design by AstroDex, printed from the designer''s own plate. The body stands 22 mm tall and uses about 6.3 cm3 of filament. Choose the plain cup or the version with a face.', 'preset', 4000, 'active', 3, 5, 15, '[{"text": "", "colors": {"body": "wood"}, "accessory": "split-ring"}]', false, 4)
  on conflict (slug) do nothing returning id into pid;
  if pid is null then return; end if;
  insert into public.product_models (product_id, source_note) values (pid, 'Bought-in design by AstroDex, from assets/clickers/Coffee_Cups_Clicker.3mf (object "NO FACE.stl", 32.1 x 39.4 x 21.7 mm, 6.33 cm3) and Happy_Coffee_Cups_.3mf (object "base cafe.stl", 39.4 x 32.1 x 21.7 mm, 6.36 cm3). Both plates also carry the designer''s own supports, SUP 1-3, which are not part of the product. File metadata records "Standard Digital File License"; the shop confirmed commercial use on 27 December 2026. Printed from the designer''s plate; the site never regenerates it.');
  insert into public.product_variants (product_id, key, name, price_delta, sort_order) values (pid, 'no-face', 'Plain cup', 0, 1);
  insert into public.product_variants (product_id, key, name, price_delta, sort_order) values (pid, 'face', 'With a face', 0, 2);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'body', 'color', 'Cup', '{"default": "wood"}', 1);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'accessory', 'accessory', 'Keychain ring', '{"default": "split-ring", "choices": [{"key": "split-ring", "label": "25 mm split ring", "amount": 0}, {"key": "none", "label": "No ring", "amount": 0}]}', 2);
end $seed$;

-- Two bodies in two colours: the bowl (extruder 4) and the matcha inside it (extruder 3).
-- The whisk is part of the matcha body, so it is a variant rather than an add-on.
do $seed$ declare pid uuid; begin
  insert into public.products (slug, category_id, name, short_description, description, generator, base_price, status, production_days_min, production_days_max, max_quantity, presets, price_confirmed, sort_order)
  values ('matcha-whisk-clicker', (select id from public.product_categories where slug = 'clickers'), 'Matcha Whisk Clicker', 'A bowl of matcha, whisk and all.', 'A bought-in design by Suri and Allen, printed from the designer''s own plate. Two pieces in two colours: the bowl and the matcha inside it. About 48 mm across and 24 mm tall, the largest of the bought-in clickers after the bee.', 'preset', 7500, 'active', 4, 6, 10, '[{"text": "", "colors": {"body": "white", "button": "matcha-green"}, "accessory": "split-ring"}]', false, 5)
  on conflict (slug) do nothing returning id into pid;
  if pid is null then return; end if;
  insert into public.product_models (product_id, source_note) values (pid, 'Bought-in design by Suri and Allen (Cozy Clickers), from assets/clickers/cozy_clickers_matcha_whisk_mw.3mf. Bowl with keychain 37.2 x 47.6 x 24.1 mm, 11.40 cm3; bowl alone 37.2 x 40.5 x 24.1 mm, 11.30 cm3; matcha with whisk 31.1 x 31.1 x 16.9 mm, 3.44 cm3; matcha alone 31.1 x 31.2 x 4.7 mm, 2.91 cm3. File metadata records "Standard Digital File License", and its description requires an active Patreon subscription to sell physical prints; the shop has confirmed it holds that subscription, and confirmed commercial use on 27 December 2026.');
  insert into public.product_variants (product_id, key, name, price_delta, sort_order) values (pid, 'whisk', 'With the whisk', 0, 1);
  insert into public.product_variants (product_id, key, name, price_delta, sort_order) values (pid, 'plain', 'Matcha only', -500, 2);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'body', 'color', 'Bowl', '{"default": "white"}', 1);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'button', 'color', 'Matcha', '{"default": "matcha-green"}', 2);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'accessory', 'accessory', 'Keychain ring', '{"default": "split-ring", "choices": [{"key": "split-ring", "label": "25 mm split ring, uses the looped bowl", "amount": 0}, {"key": "none", "label": "No ring", "amount": 0}]}', 3);
end $seed$;

-- Nine objects but under 10,000 triangles in total: a low-poly body and cap with thin
-- 0.8 mm face pieces laid on top, which is why the face takes its own colour.
do $seed$ declare pid uuid; begin
  insert into public.products (slug, category_id, name, short_description, description, generator, base_price, status, production_days_min, production_days_max, max_quantity, presets, price_confirmed, sort_order)
  values ('ghost-clicker', (select id from public.product_categories where slug = 'clickers'), 'Ghost Clicker', 'A small ghost with a face you choose.', 'A bought-in design, printed from the designer''s own plate. The body and cap are separate pieces, and the eyes and mouth are thin inlays, so the face colour goes right through rather than being painted on. About 41 mm across and 17 mm tall.', 'preset', 6000, 'active', 3, 5, 15, '[{"text": "", "colors": {"body": "white", "button": "white", "legend": "black"}, "accessory": "split-ring"}]', false, 6)
  on conflict (slug) do nothing returning id into pid;
  if pid is null then return; end if;
  insert into public.product_models (product_id, source_note) values (pid, 'Bought-in design, from assets/clickers/ghost-c.3mf. Nine objects, 9,968 triangles: body 41.0 x 38.5 x 17.2 mm, 11.70 cm3 (extruder 3); cap 35.0 x 32.5 x 7.4 mm, 1.83 cm3; and seven thin 0.8 mm pieces for the face across extruders 1 and 2. The file records no designer and no licence; the shop confirmed commercial use on 27 December 2026. If that cannot be evidenced, set this product to archived rather than deleting it.');
  insert into public.product_variants (product_id, key, name, price_delta, sort_order) values (pid, 'standard', 'Standard', 0, 1);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'body', 'color', 'Body', '{"default": "white"}', 1);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'button', 'color', 'Cap', '{"default": "white"}', 2);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'legend', 'color', 'Face', '{"default": "black"}', 3);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'accessory', 'accessory', 'Keychain ring', '{"default": "split-ring", "choices": [{"key": "split-ring", "label": "25 mm split ring", "amount": 0}, {"key": "none", "label": "No ring", "amount": 0}]}', 4);
end $seed$;

-- The heaviest print here: the shell alone is 16.4 cm3, about two and a half coffee cups.
do $seed$ declare pid uuid; begin
  insert into public.products (slug, category_id, name, short_description, description, generator, base_price, status, production_days_min, production_days_max, max_quantity, presets, price_confirmed, sort_order)
  values ('bee-clicker', (select id from public.product_categories where slug = 'clickers'), 'Bee Clicker', 'The biggest of the bunch, and the loudest.', 'A bought-in design by Tinker Link, printed from the designer''s own plate. A 47 mm shell with a layered cap on top. It uses roughly three times the filament of the coffee cup clicker, so it takes longer to print.', 'preset', 10000, 'active', 5, 7, 8, '[{"text": "", "colors": {"body": "yellow"}, "accessory": "split-ring"}]', false, 7)
  on conflict (slug) do nothing returning id into pid;
  if pid is null then return; end if;
  insert into public.product_models (product_id, source_note) values (pid, 'Bought-in design by Tinker Link, from assets/clickers/creality_bee_clicker_3mf.3mf. Five objects, all extruder 1: shell 47.3 x 45.0 x 18.4 mm, 16.36 cm3, plus four cap pieces totalling about 5.7 cm3. Three of the five are not closed solids, which the designer''s plate prints fine but a preview mesh will need repairing. File metadata records licence "CXY-SL" and the line "(c) 2026 Creality. All rights reserved."; the shop confirmed commercial use on 27 December 2026. If the CXY-SL terms do not cover selling prints, set this product to archived rather than deleting it.');
  insert into public.product_variants (product_id, key, name, price_delta, sort_order) values (pid, 'standard', 'Standard', 0, 1);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'body', 'color', 'Body', '{"default": "yellow"}', 1);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'accessory', 'accessory', 'Keychain ring', '{"default": "split-ring", "choices": [{"key": "split-ring", "label": "25 mm split ring", "amount": 0}, {"key": "none", "label": "No ring", "amount": 0}]}', 2);
end $seed$;

-- The smallest print and the densest file: 459,830 triangles on a 4.1 cm3 part.
do $seed$ declare pid uuid; begin
  insert into public.products (slug, category_id, name, short_description, description, generator, base_price, status, production_days_min, production_days_max, max_quantity, presets, price_confirmed, sort_order)
  values ('dumpling-clicker', (select id from public.product_categories where slug = 'clickers'), 'Dumpling Clicker', 'One dumpling, one satisfying press.', 'A bought-in design, printed from the designer''s own plate. One piece, 31 mm across and 17 mm tall, and the smallest of the bought-in clickers.', 'preset', 3500, 'active', 3, 5, 20, '[{"text": "", "colors": {"body": "white"}, "accessory": "split-ring"}]', false, 8)
  on conflict (slug) do nothing returning id into pid;
  if pid is null then return; end if;
  insert into public.product_models (product_id, source_note) values (pid, 'Bought-in design, from assets/clickers/mant__kafa_beyaz.3mf (a dumpling, Turkish "manti"). One object, obj_2_Dumpling.stl, 31.4 x 30.6 x 17.1 mm, 4.10 cm3, 459,830 triangles. That is about 112,000 triangles per cm3, so a web preview needs a decimated copy; the print itself comes off the designer''s plate unchanged. The file records no designer and no licence; the shop confirmed commercial use on 27 December 2026. If that cannot be evidenced, set this product to archived rather than deleting it.');
  insert into public.product_variants (product_id, key, name, price_delta, sort_order) values (pid, 'standard', 'Standard', 0, 1);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'body', 'color', 'Dumpling', '{"default": "white"}', 1);
  insert into public.customization_options (product_id, key, kind, label, config, sort_order) values (pid, 'accessory', 'accessory', 'Keychain ring', '{"default": "split-ring", "choices": [{"key": "split-ring", "label": "25 mm split ring", "amount": 0}, {"key": "none", "label": "No ring", "amount": 0}]}', 2);
end $seed$;
