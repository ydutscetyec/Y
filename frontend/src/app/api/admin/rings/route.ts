import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth";
import { route } from "@/lib/server/http";
import { optionConfig, saveRingsEverywhere } from "@/lib/server/products";

export const POST = route(async (req) => {
  const user = await requireAdmin();
  const v = z.object({ label: z.string().trim().min(1, "Give the list a name.").max(60), config: optionConfig.accessory }).parse(await req.json());
  const products = await saveRingsEverywhere(user, v.label, v.config);
  revalidatePath("/", "layout");
  return NextResponse.json({ products });
});
