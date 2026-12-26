#!/usr/bin/env node
/**
 * Apply database/migrations in order. Works on Windows, macOS and Linux; no psql needed.
 *   cd frontend && npm run migrate            (reads DATABASE_URL from frontend/.env.local)
 * Applied files are recorded, so running it again only applies new ones.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const envFile = path.join(root, "frontend/.env.local");
if (!process.env.DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
if (!process.env.DATABASE_URL) { console.error("Set DATABASE_URL in frontend/.env.local first."); process.exit(1); }
const pkg = createRequire(path.join(root, "frontend/package.json"))("postgres");
const sql = (pkg.default ?? pkg)(process.env.DATABASE_URL, { max: 1, prepare: false, onnotice: () => {} });
try {
  await sql`create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  await sql`alter table public.schema_migrations enable row level security`;
  await sql`revoke all on public.schema_migrations from public`;
  const done = new Set((await sql`select name from public.schema_migrations`).map((r) => r.name));
  const dir = path.join(root, "database/migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    process.stdout.write(`Applying ${file} ... `);
    await sql.begin(async (tx) => { await tx.unsafe(readFileSync(path.join(dir, file), "utf8")); await tx`insert into public.schema_migrations (name) values (${file})`; });
    console.log("done");
  }
  console.log("Database is up to date");
} catch (e) {
  console.error(`\nStopped, nothing from this file was kept: ${e.message}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
