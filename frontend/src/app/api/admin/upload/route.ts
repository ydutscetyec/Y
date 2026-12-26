import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { HttpError, requireAdmin } from "@/lib/server/auth";
import { ready } from "@/lib/server/env";
import { route } from "@/lib/server/http";
import { supabaseService } from "@/lib/supabase/server";

/** Trust the bytes, not the file name or the declared type. */
function sniff(b: Uint8Array): [ext: string, mime: string] | null {
  const ascii = (o: number, n: number) => String.fromCharCode(...b.slice(o, o + n));
  if (b[0] === 0x89 && ascii(1, 3) === "PNG") return ["png", "image/png"];
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["jpg", "image/jpeg"];
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return ["webp", "image/webp"];
  if (ascii(4, 8) === "ftypavif") return ["avif", "image/avif"];
  return null;
}

export const POST = route(async (req) => {
  await requireAdmin();
  if (!ready.storage) throw new HttpError(503, "Supabase Storage isn't connected yet.");
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose an image to upload.");
  if (file.size > 5 * 1024 * 1024) throw new HttpError(413, "Images can be up to 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) throw new HttpError(415, "Use a PNG, JPG, WebP or AVIF image.");
  const bucket = supabaseService().storage.from("product-images");
  const path = `${randomUUID()}.${kind[0]}`;
  const { error } = await bucket.upload(path, bytes, { contentType: kind[1], cacheControl: "31536000" });
  if (error) throw new HttpError(502, "The upload didn't go through. Try again.");
  return NextResponse.json({ url: bucket.getPublicUrl(path).data.publicUrl });
});
