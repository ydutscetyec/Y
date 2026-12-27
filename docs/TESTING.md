# Testing

| What | Command | Covers |
|---|---|---|
| Geometry | `cd backend && python -m pytest` | Printable meshes, all 26 keycaps, clearances, the built body against the shop's own CAD, API keys and input |
| Browser logic | `cd frontend && npm test` | Preview against STL to 0.02 mm, prices, deposits, design rules, webhook signatures |
| Database | `psql $DATABASE_URL -v ON_ERROR_STOP=1 -f database/tests/security.sql` | Row level security, frozen orders, payment rules. Rolls itself back. |
| Whole site | `bash scripts/local-stack/run.sh node e2e/run.mjs` | Browser run of the customer and administrator journeys, forged payments, phones, no-WebGL fallback |

The last one needs a throwaway PostgreSQL database and Chrome. On Windows use WSL, or let GitHub Actions run it:

```bash
export DATABASE_URL=postgres://... PAYMONGO_SECRET_KEY=sk_test_local PAYMONGO_WEBHOOK_SECRET=whsk_local \
  PAYMONGO_API_BASE=http://localhost:54321/v2 GENERATOR_URL=http://127.0.0.1:8000 GENERATOR_API_KEY=any-24-characters-or-more \
  BREVO_API_KEY=local-brevo-key BREVO_API_BASE=http://localhost:54321/brevo EMAIL_FROM="Y Technologies <shop@example.com>"
psql "$DATABASE_URL" -f database/tests/supabase_shim.sql && node scripts/migrate.mjs
```

## What is real and what is a stand-in

The clicker geometry is real: `test_clicker_body_is_the_shops_own_cad` builds bodies and compares them with the files in
`assets/cad`, so a change that drifts away from the shop's CAD fails rather than ships.

PostgreSQL, the generator, the production build and the browser are real. Supabase Auth, Supabase Storage, Brevo and PayMongo are replaced by `scripts/local-stack/server.mjs`, which copies the requests, tokens and signatures in their documentation. **Passing here doesn't prove the hosted services are set up correctly.** After deploying, do one registration, one test-mode payment and one STL download by hand.
