import { z } from "zod";
import { HttpError, requireUser } from "@/lib/server/auth";
import { route } from "@/lib/server/http";
import { readProof } from "@/lib/server/proofs";

export const GET = route(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(), { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, "We couldn't find that receipt.");
  const picture = await readProof(user, id);
  return new Response(picture, { headers: { "Content-Type": picture.type || "image/webp", "Cache-Control": "private, max-age=300", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
});
