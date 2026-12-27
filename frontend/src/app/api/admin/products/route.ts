import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/server/auth";
import { route } from "@/lib/server/http";
import { productDraft, saveProduct } from "@/lib/server/products";

/** Creates or updates a whole product: details, photos, versions and options together. */
export const POST = route(async (req) => {
  const user = await requireAdmin();
  const product = await saveProduct(user, productDraft.parse(await req.json()));
  revalidatePath("/", "layout");
  return NextResponse.json({ product });
});
