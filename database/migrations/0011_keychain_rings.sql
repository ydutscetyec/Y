-- The rings the shop stocks, from its own photos of 27 December 2026. They replace the
-- plain split ring on every product customers design, and put the ring option back on.
-- The photos ship with the site (frontend/public/renders/rings), so deploy the site first.
-- Running this again puts back this list and these prices, over any change made in the admin.

do $rings$
declare
  -- Extra charge in pesos. 0 means the ring is included in the product's price.
  silver_ring numeric := 0;
  gold_ring   numeric := 0;
  ball_chain  numeric := 0;
  swivel_clip numeric := 0;
  list jsonb;
begin
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'key', r.key, 'label', coalesce(r.kind || ', ', '') || r.name, 'group', r.kind,
           'amount', round(r.pesos * 100)::int,
           'image', case when r.key <> 'none' then '/renders/rings/' || r.key || '.webp' end)) order by r.n)
    into list
    from (values
      ( 1, 'silver-chain',    null,          'Silver ring with chain', silver_ring),
      ( 2, 'gold-chain',      null,          'Gold ring with chain',   gold_ring),
      ( 3, 'ball-pink',       'Ball chain',  'Pink',        ball_chain),
      ( 4, 'ball-red',        'Ball chain',  'Red',         ball_chain),
      ( 5, 'ball-blue',       'Ball chain',  'Blue',        ball_chain),
      ( 6, 'ball-gold',       'Ball chain',  'Gold',        ball_chain),
      ( 7, 'ball-purple',     'Ball chain',  'Purple',      ball_chain),
      ( 8, 'ball-green',      'Ball chain',  'Light Green', ball_chain),
      ( 9, 'clip-white',      'Swivel clip', 'White',       swivel_clip),
      (10, 'clip-black',      'Swivel clip', 'Black',       swivel_clip),
      (11, 'clip-red',        'Swivel clip', 'Red',         swivel_clip),
      (12, 'clip-pink',       'Swivel clip', 'Pink',        swivel_clip),
      (13, 'clip-hot-pink',   'Swivel clip', 'Hot Pink',    swivel_clip),
      (14, 'clip-yellow',     'Swivel clip', 'Yellow',      swivel_clip),
      (15, 'clip-orange',     'Swivel clip', 'Orange',      swivel_clip),
      (16, 'clip-navy',       'Swivel clip', 'Navy Blue',   swivel_clip),
      (17, 'clip-light-blue', 'Swivel clip', 'Light Blue',  swivel_clip),
      (18, 'clip-blue',       'Swivel clip', 'Blue',        swivel_clip),
      (19, 'clip-green',      'Swivel clip', 'Green',       swivel_clip),
      (20, 'clip-mint',       'Swivel clip', 'Mint',        swivel_clip),
      (21, 'clip-lilac-white','Swivel clip', 'Pale Lilac',  swivel_clip),
      (22, 'clip-mauve',      'Swivel clip', 'Mauve',       swivel_clip),
      (23, 'clip-purple',     'Swivel clip', 'Purple',      swivel_clip),
      (24, 'none',            null,          'No ring',     0)
    ) as r (n, key, kind, name, pesos);

  insert into public.customization_options (product_id, key, kind, label, config, sort_order, is_active)
  select p.id, 'accessory', 'accessory', 'Keychain ring', jsonb_build_object('default', 'silver-chain', 'choices', list), 5, true
    from public.products p where p.generator <> 'preset' and p.status <> 'archived'
  on conflict (product_id, key) do update set label = excluded.label, config = excluded.config, is_active = true;
end
$rings$;
