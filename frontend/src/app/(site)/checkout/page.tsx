import type { Metadata } from "next";
import { CheckoutForm } from "@/components/cart/checkout-form";
import { requireUserPage } from "@/lib/server/auth";
import { getCatalog } from "@/lib/server/catalog";
import { ready } from "@/lib/server/env";
import { waysOf } from "@/lib/server/ways";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };
export default async function Page() {
  const user = await requireUserPage("/checkout");
  const catalog = await getCatalog(), ways = waysOf(catalog);
  return <CheckoutForm user={{ name: user.name, email: user.email, phone: user.phone }} pickup={catalog.pickup} payment={catalog.payment} ways={ways} testMode={Object.values(ways).includes("online") && !ready.livePayments} />;
}
