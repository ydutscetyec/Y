-- Catalogue catch-up for databases seeded before 26 December 2026.
--
-- scripts/migrate.mjs applies each file once and records it, so edits made to
-- 0005_seed.sql after a database was seeded never reach that database. Three
-- changes landed in 0005 after the first deploy: the colour Green, nine more
-- fonts, and the clicker prices the owner gave. This file carries them across.
--
-- It is written to be safe on a shop an administrator has already edited:
--   * prices change only where no administrator has confirmed them
--   * the font list is merged, so a font an administrator added is kept
--   * Green is skipped if it is already there
-- On a database seeded from the current 0005_seed.sql every statement is a no-op.

-- 1. Green, which is not Matcha Green.
--    It belongs just before Matcha Green, so take that slot and move the rest
--    down one. sort_order is not unique, so the shift needs no juggling.
do $$
declare slot integer;
begin
  if not exists (select 1 from public.filament_colors where slug = 'green') then
    select sort_order into slot from public.filament_colors where slug = 'matcha-green';
    if slot is null then
      select coalesce(max(sort_order), 0) + 1 into slot from public.filament_colors;
    else
      update public.filament_colors set sort_order = sort_order + 1 where sort_order >= slot;
    end if;
    insert into public.filament_colors (slug, name, hex, sort_order)
      values ('green', 'Green', '#3E9B4F', slot);
  end if;
end $$;

-- 2. The nine fonts added after the first deploy. Merged onto whatever the shop
--    already offers, so an administrator's own list survives and order is kept.
do $$
declare
  shop_fonts constant jsonb :=
    '["fredoka-one","chewy","luckiest-guy","bangers","titan-one","lilita-one","bungee","lobster","pacifico","yeseva-one"]';
  opt record;
  choice record;
  merged jsonb;
begin
  for opt in select id, config from public.customization_options where kind = 'font' loop
    merged := coalesce(opt.config -> 'choices', '[]'::jsonb);
    if jsonb_typeof(merged) <> 'array' then
      merged := '[]'::jsonb;
    end if;
    for choice in select value from jsonb_array_elements(shop_fonts) loop
      if not (merged @> jsonb_build_array(choice.value)) then
        merged := merged || jsonb_build_array(choice.value);
      end if;
    end loop;
    if merged is distinct from opt.config -> 'choices' then
      update public.customization_options
        set config = jsonb_set(config, '{choices}', merged)
        where id = opt.id;
    end if;
  end loop;
end $$;

-- 3. The clicker prices the owner gave: P40 for a clicker, P40 for the first
--    slot of a name clicker and P35 for each slot after it. The per-slot charge
--    is updated before the base price, because setting price_confirmed is what
--    marks a price as the administrator's own and closes it to this file.
do $$
declare unconfirmed uuid[];
begin
  select array_agg(id) into unconfirmed from public.products
    where slug in ('clicker', 'customized-name-clicker') and price_confirmed = false;

  if unconfirmed is not null then
    update public.customization_options o
      set config = jsonb_set(config, '{charge}',
        '{"mode": "perCharacter", "included": 1, "amount": 3500}'::jsonb)
      from public.products p
      where o.product_id = p.id and p.id = any(unconfirmed)
        and p.slug = 'customized-name-clicker' and o.key = 'text';

    update public.products set base_price = 4000, price_confirmed = true
      where id = any(unconfirmed);
  end if;
end $$;
