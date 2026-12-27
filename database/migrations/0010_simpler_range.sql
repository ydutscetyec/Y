-- The shop asked for this on 27 December 2026: only its own three products, and no ring.
-- Nothing is deleted, so past orders still open. To undo either part in the admin:
--   a clicker: Products > the clicker > Publish to the shop
--   the ring:  Products > the product > Options > Keychain ring > Offer this to customers
-- Safe to run again, but that would also undo any of those choices made since.

update public.products set status = 'archived'
 where slug in ('coffee-cups-clicker', 'matcha-whisk-clicker', 'ghost-clicker', 'bee-clicker', 'dumpling-clicker');

-- "preset" is a product sold from photos. The others are the ones customers design.
update public.customization_options o set is_active = false
  from public.products p where p.id = o.product_id and o.key = 'accessory' and p.generator <> 'preset';
