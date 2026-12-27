import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { HttpError, requireAdmin } from "@/lib/server/auth";
import { ready } from "@/lib/server/env";
import { route } from "@/lib/server/http";
import { sniffImage } from "@/lib/server/image";
import { supabaseService } from "@/lib/supabase/server";

export const POST = route(async (req) => {
  await requireAdmin();
  if (!ready.storage) throw new HttpError(503, "Supabase Storage isn't connected yet.");
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose an image to upload.");
  if (file.size > 5 * 1024 * 1024) throw new HttpError(413, "Images can be up to 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) throw new HttpError(415, "Use a PNG, JPG, WebP or AVIF image.");
  const bucket = supabaseService().storage.from("product-images");
  const path = `${randomUUID()}.${kind[0]}`;
  const { error } = await bucket.upload(path, bytes, { contentType: kind[1], cacheControl: "31536000" });
  if (error) throw new HttpError(502, "The upload didn't go through. Try again.");
  return NextResponse.json({ url: bucket.getPublicUrl(path).data.publicUrl });
});
