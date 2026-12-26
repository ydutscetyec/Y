import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/server/catalog";
import { route } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const GET = route(async () => {
  const { products, colors, payment, live } = await getCatalog();
  return NextResponse.json({ products, colors, payment, live }, { headers: { "Cache-Control": "public, max-age=30" } });
});
