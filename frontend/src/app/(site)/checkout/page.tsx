import type { Metadata } from "next";
import { CheckoutForm } from "@/components/cart/checkout-form";
import { requireUserPage } from "@/lib/server/auth";
import { getCatalog } from "@/lib/server/catalog";
import { ready } from "@/lib/server/env";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };
export default async function Page() {
  const user = await requireUserPage("/checkout");
  const { pickup, payment } = await getCatalog();
  return <CheckoutForm user={{ name: user.name, email: user.email, phone: user.phone }} pickup={pickup} payment={payment} online={ready.payments} testMode={ready.payments && !ready.livePayments} />;
}
