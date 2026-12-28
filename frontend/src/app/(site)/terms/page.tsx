import type { Metadata } from "next";
import { Prose } from "@/components/layout/prose";
import { getCatalog } from "@/lib/server/catalog";
import { waysOf } from "@/lib/server/ways";

export const metadata: Metadata = { title: "Terms and conditions", alternates: { canonical: "/terms" } };
export default async function Page() {
  const catalog = await getCatalog(), { payment, site } = catalog;
  const online = Object.values(waysOf(catalog)).includes("online");
  const contact = site.supportEmail || site.supportPhone;
  return <Prose title="Terms and Conditions" lead="What you can expect from us, and what we need from you, when you order." sections={[
    ["Custom orders", ["Every product is made to the design you approve in the studio. Check the spelling, colors and options before you order, because we print exactly what is shown in your order.", "Colors on screens differ from printed filament, and 3D-printed surfaces show fine layer lines. Both are normal."]],
    ["Prices and down payment", [`Prices are in Philippine pesos and are fixed when you place your order. Production starts after a ${payment.depositPercent}% down payment is confirmed. The rest is due before or at pickup.`]],
    ["Payments", online ? ["GCash and Maya payments are processed by PayMongo. An order counts as paid only once PayMongo confirms the payment to us."] : ["You send GCash or Maya payments to the account shown on your order, then upload the receipt. We check each payment by hand, and an order counts as paid once we've confirmed that the money arrived.", "If we can't confirm a payment we'll tell you why, and you can send a new receipt."]],
    ["Production and pickup", ["Production times are estimates counted from the day your down payment is confirmed. Orders are for pickup only. We'll notify you when yours is ready."]],
    ["Changes, cancellations and problems", [`You can cancel an order yourself in My Orders until you send a payment. After that, or to change an order, contact us as soon as possible. Once printing has started we may not be able to. If your order arrives with a printing or assembly defect, tell us and we'll look into it with you.${contact ? ` You can reach us at ${contact}.` : ""}`, "Nothing here limits your rights under the Consumer Act of the Philippines."]],
    ["What you may print", ["Don't submit names or text that are unlawful, hateful, or that you don't have the right to use. We may decline an order for these reasons and return what you paid."]],
  ]} />;
}
