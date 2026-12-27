"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "./auth";
import type { FormState } from "@/lib/form-state";
import { asCustomer } from "./db";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(120),
  phone: z.string().trim().max(30).refine((v) => !v || /^(\+?63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}$/.test(v), "Enter a Philippine mobile number, like 0917 123 4567."),
});
export async function saveProfile(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const p = schema.safeParse({ name: f.get("name"), phone: f.get("phone") });
  if (!p.success) return { error: p.error.issues[0].message };
  await asCustomer(user.id, (tx) => tx`update profiles set full_name = ${p.data.name}, phone = ${p.data.phone} where id = ${user.id}`);
  revalidatePath("/account", "layout");
  return { message: "Profile saved" };
}
