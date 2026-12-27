-- Letters on the clickers in any of the shop's fonts, at the same price.
-- Fredoka One is the lettering the keycaps have always had, so orders and carts from
-- before this stay exactly as they were. The site draws the other fonts from this
-- version on, so deploy the site first.
-- Safe to run again: a product that already has a font list is left as the shop set it.

do $$
declare pid uuid;
begin
  for pid in
    select p.id from public.products p
    where p.generator in ('clicker', 'name-clicker')
      and not exists (select 1 from public.customization_options o where o.product_id = p.id and o.kind = 'font')
  loop
    -- right after the name, ahead of the colors
    update public.customization_options set sort_order = sort_order + 1 where product_id = pid and sort_order >= 2;
    insert into public.customization_options (product_id, key, kind, label, config, sort_order, is_active)
    values (pid, 'font', 'font', 'Font',
      '{"default": "fredoka-one", "choices": ["fredoka-one", "chewy", "luckiest-guy", "bangers", "titan-one", "lilita-one", "bungee", "lobster", "pacifico", "yeseva-one"]}'::jsonb,
      2, true);
  end loop;
end $$;
