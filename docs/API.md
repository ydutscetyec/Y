# Generator API

FastAPI, `backend/`. Send `X-API-Key` on everything except `/health`. Interactive docs are at `/docs` outside production.

| Method | Path | Body |
|---|---|---|
| GET | `/health` | |
| POST | `/api/v1/generate/keychain` | `text`, `scale` (1.0 to 2.5, default 1.8), `colors: {plate, letters}` |
| POST | `/api/v1/generate/clicker` | `legend` (one character, or null), `colors: {body, button, legend}` |
| POST | `/api/v1/generate/name-clicker` | `text`, `colors: {body, button, legend}` |
| POST | `/api/v1/generate/roll-on-holder` | `text`, `top` (`heart` or `side`), `flower` (true or false), `colors: {body, cap, heart, letters}` |

All three also take `font`, `delivery` and `reference`. Unknown fields are rejected.

- `delivery: "zip"` returns a zip with one STL per color, a GLB preview and `manifest.json`. A lettered clicker also gets `NAME_buttons_with_letters.3mf`.
- `delivery: "storage"` (default) needs a `reference`, uploads to the private bucket and returns paths and measurements.

```powershell
curl.exe -X POST http://127.0.0.1:8000/api/v1/generate/keychain -H "X-API-Key: $env:GENERATOR_API_KEY" -H "Content-Type: application/json" -d '{\"text\":\"Mika\",\"delivery\":\"zip\"}' -o mika.zip
```

| Status | Meaning |
|---|---|
| 401 | Missing or wrong key |
| 422 | The design can't be made. `error.code` is `empty_text`, `unsupported_character`, `too_long`, `plate_split`, `tab_detached`, `too_large` or `bad_mesh` |
| 502 / 503 | Storage failed / isn't configured |

STL parts are laid out for the bed: keychain letters flat, clicker body with the switch plate down, lettered keycaps face up in rows of five with their letters in place, blank keycaps face down. The button and legend STLs share one origin, so a slicer that loads them together as one object keeps them aligned. `NAME_buttons_with_letters.3mf` has that done already: one object per key, the button on filament 1 and the letter on filament 2, no printer settings. Every part is checked for a closed surface, consistent winding, the expected number of bodies and bed size before it is returned.

# Website routes

JSON, same-origin, session cookie. Errors are `{ "error": "message for people" }`.

| Route | Access |
|---|---|
| `GET /api/health`, `/api/catalog`, `/api/session` | Anyone |
| `GET, PUT, POST /api/cart` (POST merges) | Customer |
| `POST /api/designs`, `DELETE /api/designs/:id` | Customer |
| `POST /api/checkout`, `POST /api/orders/:number/pay`, `POST /api/orders/:number/proof`, `POST /api/orders/:number/cancel`, `GET /api/orders/:number/status` | Customer, own orders |
| `GET /api/payments/:id/proof` (the receipt picture) | The customer who sent it, and administrators |
| `POST /api/webhooks/paymongo` | PayMongo signature |
| `GET, POST /api/admin/models/:item`, `GET /api/admin/models/:item/:part`, `POST /api/admin/upload` | Administrator |
