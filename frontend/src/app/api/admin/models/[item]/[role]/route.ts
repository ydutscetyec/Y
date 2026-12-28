import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, requireAdmin } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import type { ModelManifest } from "@/lib/server/generator";
import { route } from "@/lib/server/http";
import { supabaseService } from "@/lib/supabase/server";

/** STL parts get a one-minute signed link. `role` is a part name, "keys" for the two-color 3MF, or "preview" for the GLB. */
export const GET = route(async (_req, ctx: { params: Promise<{ item: string; role: string }> }) => {
  await requireAdmin();
  const { item, role } = await ctx.params;
  const [row] = await sql()`select models from order_items where id = ${z.uuid().parse(item)}`;
  const m = row?.models as ModelManifest | null;
  const part = role === "keys" ? m?.keys : m?.parts.find((p) => p.role === role);
  const path = role === "preview" ? m?.preview_path : part?.path;
  if (!m || !path) throw new HttpError(404, "These files haven't been generated yet.");
  const bucket = supabaseService().storage.from(m.bucket);
  if (role === "preview") {
    // the 3D viewer fetches this, so it is streamed from here instead of redirecting to another origin
    const { data, error } = await bucket.download(path);
    if (error || !data) throw new HttpError(502, "Storage couldn't find that file. Generate it again.");
    return new Response(data.stream(), { headers: { "Content-Type": "model/gltf-binary", "Cache-Control": "private, no-store" } });
  }
  const { data, error } = await bucket.createSignedUrl(path, 60, { download: part!.file });
  if (error || !data) throw new HttpError(502, "Storage couldn't find that file. Generate it again.");
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: { "Cache-Control": "private, no-store" } });
});
