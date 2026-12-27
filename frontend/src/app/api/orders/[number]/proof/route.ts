import { NextResponse } from "next/server";
import { HttpError, requireUser } from "@/lib/server/auth";
import { route } from "@/lib/server/http";
import { limit } from "@/lib/server/limit";
import { proofSchema, submitProof } from "@/lib/server/proofs";

/** A receipt for a GCash or Maya transfer. It waits for an administrator; nothing is paid yet. */
export const POST = route(async (req, ctx: { params: Promise<{ number: string }> }) => {
  const user = await requireUser(), { number } = await ctx.params;
  limit(`proof:${user.id}`, 15, 60, "That's a lot of uploads. Try again in an hour, or message us.");
  const f = await req.formData();
  const input = proofSchema.parse({ method: f.get("method"), amount: f.get("amount"), reference: f.get("reference") ?? "" });
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) throw new HttpError(400, "Add a screenshot of your receipt.");
  await submitProof(user, number, input, file);
  return NextResponse.json({ ok: true });
});
