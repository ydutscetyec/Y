# Y Technologies

Online store for customized 3D-printed keychains and clickers. Customers design in 2D and 3D, pay a down payment by GCash or Maya, and pick up. The design they approve is the design that gets printed: the browser preview and the STL generator read the same dimensions and the same letter outlines, and for the clickers both read the shop's own CAD.

| Folder | What it is |
|---|---|
| `frontend/` | Next.js site: storefront, studio, checkout, customer account, admin dashboard, API routes |
| `backend/` | FastAPI service that turns a design into STL and GLB files |
| `database/` | Supabase migrations, security rules, starter data, security tests |
| `e2e/` | Browser test of the whole journey, including attack attempts |
| `assets/cad/` | Y Technologies' own CAD for the clicker range. The source of truth for those products |
| `scripts/` | CAD import, migrations, geometry export, product renders, local stand-ins for outside services |
| `docs/` | [Deployment](docs/DEPLOYMENT.md), [architecture](docs/ARCHITECTURE.md), [API](docs/API.md), [testing](docs/TESTING.md), [branding and missing assets](docs/BRANDING.md) |

## Run it on Windows

You need Node.js 22 and, for STL files, Python 3.12.

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:3000. With no settings at all the shop and studio work on the starter catalog. Accounts, orders and the admin dashboard need Supabase: copy the first block of `.env.example` to `frontend\.env.local`, fill it in, then

```powershell
npm run migrate      # creates the tables, rules and starter products
npm run dev
```

Register on the site, then make yourself an administrator in the Supabase SQL editor:

```sql
select public.grant_admin('you@example.com');
```

The STL generator runs in a second window:

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
$env:GENERATOR_API_KEY = "the same value as in frontend\.env.local"
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

## Changing things

| To change | Do this |
|---|---|
| Prices, options, colors, stock, deposit, pickup, announcement | Admin dashboard |
| The clicker's shape, or its keycaps | Replace the file in `assets/cad/`, then `python scripts/import_cad.py` and `python scripts/export_geometry.py` |
| A dimension that is not in the CAD | Edit `backend/app/geometry/params.json`, then `python scripts/export_geometry.py` |
| Fonts | Add the file and an entry in `backend/app/geometry/fonts/`, run the export, list it in `frontend/src/lib/geometry/font.ts`, then tick it in the admin dashboard |
| Logo | [docs/BRANDING.md](docs/BRANDING.md) |
| Starter catalog | Edit `frontend/src/lib/catalog/seed.json`, then `python scripts/build_seed.py` (new databases only) |
