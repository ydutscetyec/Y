# Deployment

Do the steps in order. Steps 1 to 3 give you a working test site; 4 to 6 are for taking real orders.

## 1. GitHub

Create an empty repository named `y-technologies` (no README), then from this folder:

```powershell
git remote add origin https://github.com/YOUR-NAME/y-technologies.git
git push -u origin main
```

## 2. Supabase

1. Create a project. Singapore is the closest region.
2. Copy the first block of `.env.example` to `frontend\.env.local` and fill in:

| Variable | Where to find it |
|---|---|
| `DATABASE_URL` | Connect > **Transaction pooler** (port 6543). Put your password in, and add `?sslmode=require`. The direct connection is IPv6 only and won't work from Render without a paid add-on. |
| `SUPABASE_URL` | Project Settings > API |
| `SUPABASE_ANON_KEY` | The `anon` key, or the new publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | The `service_role` key, or a new secret key. Never put it in client code. |

3. Create the tables. Either way creates the two storage buckets and the starting catalogue.

   - **No checkout needed:** open the Supabase dashboard > SQL Editor > New query, paste
     the whole of `database/bootstrap.sql`, and Run. It refuses to run twice.
   - **From a checkout:** `cd frontend`, `npm install`, `npm run migrate`.

   > **Changing the catalogue later.** `npm run migrate` applies each file in
   > `database/migrations` once and records it, so editing `0005_seed.sql` after a
   > database has been seeded changes nothing on that database. Seed files describe a
   > *new* shop. To change a shop that already exists, either edit it in the admin
   > dashboard, or add a numbered migration that brings older databases forward —
   > `0006_catalog_catchup.sql` is the worked example, and shows the two rules such a
   > file should follow: never change a price an administrator has confirmed, and
   > merge lists rather than replacing them.
4. Authentication > URL Configuration: set Site URL to your site's address, and add `https://YOUR-SITE/auth/confirm**` and `http://localhost:3000/auth/confirm**` to Redirect URLs.
5. Authentication > Emails: point the links at this site, so they also work when the email is opened on another device.
   - Confirm signup: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`
   - Reset password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
6. **Before customers sign up:** connect email (next section). Supabase's built-in sender only delivers to members of your own Supabase team and stops at 2 emails an hour, so customers would never get their confirmation email.

### Email

The website sends its own emails through [Brevo](https://www.brevo.com): account confirmation, password reset, order placed, payment received and every status change, including "ready for pickup". The free plan covers 300 emails a day. It uses Brevo's web API because Render's free plan blocks the ports ordinary email (SMTP) needs.

1. Create a Brevo account. Senders, Domains & Dedicated IPs > Senders: add the address customers should see, and confirm it from the email Brevo sends you. A Gmail address works to start with; an address on your own domain is less likely to land in spam.
2. Settings > SMTP & API > API keys: create a key.
3. Settings > Security > Authorized IPs: turn off blocking of unknown IP addresses. Render's addresses change, and Brevo would start refusing the website.
4. On the Render **website** service > Environment, add `BREVO_API_KEY` (the key) and `EMAIL_FROM`, for example `Y Technologies <you@gmail.com>`. Save, and let it redeploy.
5. `/admin/settings` should now show "Email (Brevo): Connected". Create a test account with an address that isn't yours at Supabase.

With Brevo connected, steps 4 and 5 above no longer matter: the links are built by the website itself.

## 3. Render

> **Auto-deploy.** Check Settings > Build & Deploy on each service. With it off, a push
> changes nothing until you press Manual Deploy, which makes the site look stuck on an
> old build. The blueprint also filters builds by path: the web service only rebuilds for
> changes under `frontend/`, and the generator for changes under `backend/`.


1. New > Blueprint > choose the repository. Render reads `render.yaml` and creates two services.
2. Enter the values it asks for. Leave the two PayMongo values as `unset` if you don't use it; customers then pay by receipt (step 4).
3. When both are live, open `https://YOUR-SITE/api/health`. Each connected service shows `true`, and `version` is the commit that is running.
4. Register on the site, confirm your email, then run `select public.grant_admin('you@example.com');` in the Supabase SQL editor.
5. In `/admin`, work through "Before you launch": prices, pickup, contact details, colors.

The generator is reached by its public address because free Render services can't receive private network traffic; its API key protects it. If you upgrade it to a paid plan you can switch `GENERATOR_URL` to `property: hostport`.

**Free plan:** a service sleeps after 15 minutes without visitors and takes about a minute to wake. That is fine for testing. For real orders, use a paid plan for the website so the shop opens right away and PayMongo's webhook isn't left waiting. The generator can stay free; the first STL download of the day will just be slow.

## 4. Taking payments

### GCash and Maya with an uploaded receipt

No payment processor needed. The customer places the order, sends the money from their own app, then uploads the receipt and its reference number. You compare it with your GCash or Maya account and approve or reject it.

1. The database needs migration `0009_payment_proofs.sql`. A new shop has it already. For an existing one, run `npm run migrate`, or paste the file into the Supabase SQL Editor and press Run. It is safe to run twice.
2. `/admin/payments` > Your GCash and Maya: enter the number and the account name, and a QR code if you like. Save.
3. `/admin/products`: confirm your prices. A product whose price nobody has confirmed can't be ordered this way.
4. New receipts show on the dashboard, next to Payments in the menu, and by email to every administrator once Brevo is connected.

Approve a payment only after you see it in your own account. A screenshot is easy to edit. The website refuses a reference number that was already used, keeps receipts in a private bucket (`payment-proofs`) that only the customer and administrators can open, and records who approved what in the activity log.

A wallet with a number saved uses receipts. Clear the number and PayMongo takes over for it, if it is connected.

### PayMongo, test mode (optional)

1. Developers > API keys: copy the **test** secret key to `PAYMONGO_SECRET_KEY`.
2. Create the webhook once, from PowerShell:

```powershell
$key = "sk_test_..."
$auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${key}:"))
$body = '{"data":{"attributes":{"url":"https://YOUR-SITE/api/webhooks/paymongo","events":["checkout_session.payment.paid"]}}}'
$r = Invoke-RestMethod -Method Post -Uri https://api.paymongo.com/v1/webhooks -Headers @{Authorization="Basic $auth"} -ContentType application/json -Body $body
$r.data.attributes.secret_key
```

   The Webhooks page in the PayMongo dashboard does the same.
3. Put the printed secret in `PAYMONGO_WEBHOOK_SECRET` and redeploy.
4. Order something. Check that it becomes "Down Payment Received", and that the payment shows in `/admin/payments`.

This integration was built from PayMongo's documentation and tested against a local stand-in, so treat this test order as the real first test. If Maya is refused, check the method name: the code sends `paymaya` (`METHOD_IDS` in `frontend/src/lib/server/paymongo.ts`).

## 5. Going live

- PayMongo activates GCash and Maya after reviewing your business. Until then only test mode works.
- Create a second webhook with the **live** key; its secret is different.
- Replace both variables together. The site refuses test payments on a live key and the other way round.
- Confirm every product price in the admin dashboard. Live checkout refuses prices nobody has confirmed.
- Read `/terms` and `/privacy`. They describe how the site works today; adjust them to your own policies.
- Print one of each product from its generated STL and tick "I've printed this model".

## 6. Custom domain

1. Render > website service > Settings > Custom Domains. Add the domain and create the DNS record it shows.
2. Set `SITE_URL=https://yourdomain.com` on the website service. This updates links, sitemap, payment redirects and email links.
3. Update the Site URL and Redirect URLs in Supabase, and the webhook address in PayMongo.

## If something goes wrong

| Symptom | Check |
|---|---|
| "Accounts aren't connected" | `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_ANON_KEY` are all set |
| No confirmation email | `/admin/settings` shows Email as connected; then the Render logs (search for `[email]`) and Brevo > Transactional > Logs. 401 in the logs is usually step 3 of "Email" |
| Pages load for ever, or show the wrong things | Compare `version` in `/api/health` with the latest commit on GitHub. If it's older, Render hasn't deployed it: Manual Deploy > Deploy latest commit |
| Email link says it expired | Redirect URLs include `/auth/confirm**` |
| Paid, but the order is still pending | PayMongo > Webhooks > recent deliveries. 401 means the secret doesn't match. Opening the order page also re-checks with PayMongo. |
| STL download times out | The free generator was asleep. Wait a minute and try again. |
| `prepared statement` errors | Something else is using the transaction pooler; this app already has them off |
