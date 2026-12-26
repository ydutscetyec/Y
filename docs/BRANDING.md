# Branding and missing assets

## Logo (needed)

No logo file was supplied, so the site uses a **temporary** keycap mark. To replace it:

1. Put your files in `frontend/public/brand/`: one for light backgrounds, one for the navy header and footer. SVG is best; a PNG 200 px tall or more with a transparent background works.
2. In `frontend/src/lib/brand.ts` set the two paths, set `ratio` to width ÷ height, and set `temporary: false`.
3. Replace `frontend/src/app/icon.svg` (browser tab) and `frontend/public/og.png` (1200 × 630, shown when a link is shared).

## Other assets

| Asset | Now | To finish |
|---|---|---|
| Product photos | Renders of the actual print geometry, labeled as renders | Upload photos in Admin > Products. The first one replaces the render. |
| Clicker body | Rebuilt from measurements of your reference STL (24 × 24 × 17 mm). The size of the ring tab was worked out from the part's volume. | Compare with the original STL and correct `clicker` in `params.json` if needed |
| Name clicker, keycaps | Your v1 generator scripts, refactored | Print a test: see below |
| Filament colors | Approximate values | Compare with printed samples, then save each one in Admin > Colors |
| Prices | Keychain ₱35 / ₱40 / ₱50 by length, from your Batch 2 orders. Clickers: placeholders. | Confirm each in Admin > Products |
| Pickup place, contact, social links | Empty | Admin > Pickup Settings and Website Settings |

## Test prints before selling clickers

Check on a real switch, and change the value in `backend/app/geometry/params.json` if it's off:

- `keycap.cross_w` 1.35 mm: the keycap pushes onto the stem without splitting or slipping. Adjust by 0.05.
- `keycap.seat_above_plate` 3.9 mm: assumes the stem tip sits 9.5 mm above the plate. The key should travel fully before the skirt touches.
- `keycap.legend_clearance` 0.25 mm: the letter presses into its pocket.
- `name_clicker.plate` 1.5 mm: don't change this. MX clips only latch on 1.5 mm.

## Product renders

```powershell
cd scripts; npm install; node render-products.mjs      # with the site running (npm run dev)
```

Scenes are in `scripts/shots.json`.
