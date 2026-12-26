import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, requireAdmin } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import type { ModelManifest } from "@/lib/server/generator";
import { route } from "@/lib/server/http";
import { supabaseService } from "@/lib/supabase/server";

/** Hands out a one-minute signed link to a stored file. `role` is a part name or "preview". */
export const GET = route(async (_req, ctx: { params: Promise<{ item: string; role: string }> }) => {
  await requireAdmin();
  const { item, role } = await ctx.params;
  const [row] = await sql()`select models from order_items where id = ${z.uuid().parse(item)}`;
  const m = row?.models as ModelManifest | null;
  const part = m?.parts.find((p) => p.role === role);
  const path = role === "preview" ? m?.preview_path : part?.path;
  if (!m || !path) throw new HttpError(404, "These files haven't been generated yet.");
  const { data, error } = await supabaseService().storage.from(m.bucket).createSignedUrl(path, 60, part ? { download: part.file } : undefined);
  if (error || !data) throw new HttpError(502, "Storage couldn't find that file. Generate it again.");
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: { "Cache-Control": "private, no-store" } });
});
