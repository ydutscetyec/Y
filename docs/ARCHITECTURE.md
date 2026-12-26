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

## Money

- Amounts are integer centavos.
- The browser sends designs and quantities. `quote()` in `orders.ts` reprices everything from the database and ignores any amount in the request.
- Prices, colors and names are frozen in `order_items.snapshot`. Triggers reject later edits to order totals, items and paid payments, even from the server.
- `orders.amount_paid` is only ever written by a trigger that sums paid payments.
- An online payment becomes paid in one function, `applyPaidSession()`, reached from a webhook with a valid signature or from a server-to-server lookup with the secret key. The return page never decides anything.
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
