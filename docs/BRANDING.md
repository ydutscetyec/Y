# Branding and missing assets

## Logo (needed)

No logo file was supplied, so the site uses a **temporary** keycap mark. To replace it:

1. Put your files in `frontend/public/brand/`: one for light backgrounds, one for the navy header and footer. SVG is best; a PNG 200 px tall or more with a transparent background works.
2. In `frontend/src/lib/brand.ts` set the two paths, set `ratio` to width ÷ height, and set `temporary: false`.
3. Replace `frontend/src/app/icon.svg` (browser tab) and `frontend/public/og.png` (2400 × 1260, shown when a link is shared; raise its `?v=` in `layout.tsx`, or Facebook keeps the old one).

## Other assets

| Asset | Now | To finish |
|---|---|---|
| Product photos | Renders of the actual print geometry, labeled as renders | Upload photos in Admin > Products. The first one replaces the render. |
| Clicker body, keycaps, letters | Your own CAD in `assets/cad`, imported by `scripts/import_cad.py`. Nothing re-modelled. | Print a test: see below |
| Clicker letters in other fonts | The same fonts as the keychains, fitted to the keycap, no stroke under 1 mm | Print one letter in Yeseva One, Lobster and Pacifico: they have the finest strokes |
| Keycaps for 0–9 | Missing. `A-Z_Round.step` has letters only, so clicker names are letters only and the digit preset was dropped. | Send a digit sheet in the same layout and re-run the importer |
| Filament colors | Approximate values. Green (#3E9B4F) was added alongside Matcha Green and has not been matched to a real spool at all. | Compare with printed samples, then save each one in Admin > Colors |
| Prices | Clickers are your own figures and ship confirmed: ₱40 a clicker, and ₱40 for the first key plus ₱30 a key after that, your figure of 28 December 2026. Keychain ₱35 / ₱45 / ₱60 by length, your figures of 27 December 2026. | Run migrations 0013 and 0015 on the live database |
| Pickup place, contact, social links | Empty | Admin > Pickup Settings and Website Settings |

## Test prints before selling clickers

The printed geometry is yours, so the body, the pocket and the keycap need no checking here. What has never been assembled and tested is the three of them together with a switch. Print a two-key clicker and check:

- **The switch holds.** It presses into the 14 mm pocket and seats on the rim at z = 10 mm without rocking. Nothing in the site changes this; if it is loose, the pocket in the CAD is the thing to change.
- **The key travels fully.** Press it to the bottom. The keycap should not touch the module's rim before the switch bottoms out. If it does, lower `keycap.seat_above_plate` in `backend/app/geometry/params.json` and run `python scripts/export_geometry.py`.
- **Where the keycap sits.** It should look like it does in the preview, about 1 mm down inside the 22 mm opening. That one number, `keycap.seat_above_plate` (6.0 mm), is the height of an MX top housing rather than anything measured from your files — it is the only dimension on the clicker that the site guesses, and it only moves the preview.
- **The stem fits.** Lettered caps now stand on their skirt and stem, so a squashed first layer can tighten the cross-shaped hole. If the cap won't press onto the switch, set elephant foot compensation to 0.2 mm in the slicer.
- **The letter is clean.** It is printed into the cap in a second colour on the CFS, 0.4 mm deep and 0.4 mm above the face. Open `NAME_buttons_with_letters.3mf`: caps face up, no supports, button on filament 1, letter on filament 2. Look for gaps along the edges, and for the button's colour showing through a light letter. If it does, raise `legend.depth` in `backend/app/geometry/params.json` to 0.6 and run `python scripts/export_geometry.py`.

## Fonts

Ten, all free to use commercially: Fredoka One, Chewy, Luckiest Guy, Bangers, Titan One,
Lilita One, Bungee, Lobster, Pacifico and Yeseva One. Eight are under the SIL Open Font
Licence and two, Chewy and Luckiest Guy, under Apache 2.0; each licence sits next to its
font file in `backend/app/geometry/fonts`.

Bungee and Luckiest Guy are capitals-only by design, so a lower-case name comes out in
capitals. Both are wide, and a long name in them can pass the 200 mm the bed takes — the
studio says so rather than letting it through.

A test refuses any font whose letters come out thinner than 2 mm at the printed size, so
a font that cannot be printed cannot be offered. Tick which ones a product offers in
Admin > Products.

All ten travel with the studio page, about 170 KB compressed of its 754 KB. If that
starts costing customers on mobile, the fix is to fetch a font when it is chosen rather
than shipping all ten up front.

## Product renders

```powershell
cd scripts; npm install; node render-products.mjs      # with the site running (npm run dev)
```

Scenes are in `scripts/shots.json`.
