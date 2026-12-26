#!/usr/bin/env bash
# Apply database/migrations in order. Usage: DATABASE_URL=postgres://... scripts/migrate.sh
# Applied files are recorded, so running it again only applies new ones.
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL first}"
cd "$(dirname "$0")/../database/migrations"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qc "create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz default now()); alter table public.schema_migrations enable row level security;"
for f in *.sql; do
  if [ "$(psql "$DATABASE_URL" -tAc "select count(*) from public.schema_migrations where name = '$f'")" = 0 ]; then
    echo "Applying $f"
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q --single-transaction -f "$f" -c "insert into public.schema_migrations (name) values ('$f')"
  fi
done
echo "Database is up to date"
