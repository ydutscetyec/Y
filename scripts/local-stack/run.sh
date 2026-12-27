#!/usr/bin/env bash
# Start the stand-ins, the generator and a production build of the site, then run a command.
# Needs DATABASE_URL (a throwaway database with the shim and migrations applied).
set -euo pipefail
cd "$(dirname "$0")/../.."
curl -s -o /dev/null http://127.0.0.1:3000 && { echo "Something is already running on port 3000. Stop it first, or you'd be testing that."; exit 1; }
export SUPABASE_URL=${SUPABASE_URL:-http://localhost:54321} SITE_URL=${SITE_URL:-http://localhost:3000}
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
node scripts/local-stack/server.mjs > /tmp/yt-stack.log &
# the site reaches the database through a stand-in for Supabase's pooler, as it does live
node scripts/local-stack/pooler.mjs > /tmp/yt-pooler.log & sleep 2
POOLED=$(node -e 'const u = new URL(process.env.DATABASE_URL); u.hostname = "127.0.0.1"; u.port = "6543"; console.log(u.href)')
export $(grep -E '^(SUPABASE_ANON_KEY|SUPABASE_SERVICE_ROLE_KEY)=' /tmp/yt-stack.log | xargs)
(cd backend && exec python -m uvicorn app.main:app --port 8000 > /tmp/yt-generator.log 2>&1) &
(cd frontend && [ -d .next/standalone ] || npm run build)
cp -r frontend/public frontend/.next/standalone/ && mkdir -p frontend/.next/standalone/.next && cp -r frontend/.next/static frontend/.next/standalone/.next/
(cd frontend && DATABASE_URL=$POOLED PORT=3000 HOSTNAME=0.0.0.0 NODE_ENV=production exec node .next/standalone/server.js > /tmp/yt-web.log 2>&1) &
for _ in $(seq 40); do curl -sf "$SITE_URL/api/health" > /dev/null && curl -sf http://127.0.0.1:8000/health > /dev/null && break; sleep 1; done
"$@"
