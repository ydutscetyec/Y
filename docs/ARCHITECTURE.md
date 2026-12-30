# Architecture

```
Browser ── Next.js (Render) ──┬── Supabase Postgres   catalog, orders, payments
   │           │              ├── Supabase Auth       accounts
   │           │              ├── Supabase Storage    STL, GLB, product photos
   │           │              └── PayMongo            hosted checkout
   │           └── FastAPI generator (Render) ── Supabase Storage
   └── redirected to PayMongo to pay ── webhook ── Next.js
```

## One design object

```ts
{ generator: "name-keychain", text: "Mika", font: "fredoka-one",
  colors: { letters: "white", plate: "lake-blue" }, accessory: "split-ring" }
```

The studio edits it. The 2D view, 3D view, cart, saved designs, order snapshot and STL generator all read it.

`backend/app/geometry` owns the numbers. `scripts/export_geometry.py` copies the dimensions and flattened letter outlines into `frontend/src/lib/geometry/data`. The browser engine (`keychain.ts`, `clicker.ts`) mirrors `layout.py`, and `parity.test.ts` fails if the two differ by more than 0.02 mm on size, letter positions, ring hole or area.

### Where the clicker geometry comes from

The clicker range is not modelled in this repository. `assets/cad` holds Y Technologies' own CAD — the switch module, the keyring tab and the A–Z round keycaps — and `scripts/import_cad.py` measures it into `backend/app/geometry/parts`: three meshes, 26 letter outlines, and the profiles traced off them. Both sides read that one folder, so:

- the STL a customer's order produces is their CAD, tiled and welded, not a copy of it;
- `clicker.ts` draws the keyring tab and the keycaps from the same meshes, and draws the body from the traced profiles, because tiled copies of a module share a wall and two coincident faces would fight over every joint;
- what varies per order is which letters, and nothing else.

`test_clicker_body_is_the_shops_own_cad` builds one-, two- and three-key bodies and checks them against the files in `assets/cad` — same size to a micron, same volume to one part in ten thousand. Change the CAD, re-run the importer and the export, and that test says whether the site still agrees with it.

A letter can also be set in any of the shop's fonts. Fredoka One is the CAD's own lettering; for the others `legend()` in `parts.py` (and `letterShape()` in the browser) fits the font's capital to the keycap and thickens the hairlines of Lobster, Pacifico and Yeseva One, so no stroke is under 1 mm. The sizes are in the `legend` block of `params.json`.

A letter is set into its cap rather than glued on top of it: `_assemble()` cuts the letter out of the cap, `legend.depth` deep, and fills it with a letter that goes on `legend.raise` above the face. Lettered caps therefore print face up; the roof spans 5 mm between skirt and stem, which needs no supports. `keys_3mf()` in `export.py` writes them as one two-part object per key, with the filament numbers where Creality Print, OrcaSlicer and Bambu Studio keep them. The browser draws the cap without the pocket, because the letter covers it.

Two things follow from the CAD rather than from a decision here: keycaps exist for A–Z only, so clicker names are letters; and a name is capped at eight keys, which is what the 220 mm bed takes at the CAD's 23.5 mm pitch.

## Money

- Amounts are integer centavos.
- The browser sends designs and quantities. `quote()` in `orders.ts` reprices everything from the database and ignores any amount in the request.
- Prices, colors and names are frozen in `order_items.snapshot`. Triggers reject later edits to order totals, items and paid payments, even from the server.
- `orders.amount_paid` is only ever written by a trigger that sums paid payments.
- A customer can cancel an order only while it is unpaid and no receipt is waiting (`cancelOrder()` in `orders.ts`). It closes any open PayMongo page first and decides under the order's row lock, so a payment sent at the same moment is never lost.
- An online payment becomes paid in one function, `applyPaidSession()`, reached from a webhook with a valid signature or from a server-to-server lookup with the secret key. The return page never decides anything.
- A receipt for a GCash or Maya transfer is a pending `manual` payment with a picture. Only `reviewProof` turns it into a paid one, and only an administrator can call that. One waits per order at a time.
- One open PayMongo session per order. Switching method expires the old link first, as PayMongo advises.

## Access

- Customer pages query as the `authenticated` role with the customer's id, so row level security applies on top of the `where` clause.
- Browsers can read the catalog and their own rows. No policy lets them write orders, payments, prices or roles.
- Every admin page, action and route checks the role in the database. Changes are written to `admin_audit_logs` in the same transaction.
- STL files are in a private bucket and handed out as one-minute links.

## Decisions worth knowing

- **Geometry runs in the browser**, not through the API, so typing stays instant and a sleeping generator can't block an order.
- **Integer polygon math (Clipper)** mirrors Shapely. Both use round joins with matching arc tolerance.
- **The generator is stateless** and writes nothing to disk. Render's disk is wiped on deploy.
- **Secondary text is `#5A667D`**, one step darker than the brief's `#758096`, which measures about 3.9:1 on white and fails WCAG AA at body size. The original is used for large text and icons.

### Roll-on holder

Only the name differs between orders. Body, cap and heart are made once by `scripts/build_holder.cjs` from the shop's own generator (`assets/cad/roll-on-holder/core.js`) at the bottle sizes in `params.json` under `holder`, which the owner measured. To fit another bottle, change those sizes, then run `node scripts/build_holder.cjs` and `python scripts/export_geometry.py`. The body prints lying on its back so only the name's few layers need a second color. `backend/tests/test_holder.py` puts a virtual bottle in the real parts.
