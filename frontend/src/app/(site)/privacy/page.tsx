import type { Metadata } from "next";
import { Prose } from "@/components/layout/prose";
import { getCatalog } from "@/lib/server/catalog";
import { ready } from "@/lib/server/env";

export const metadata: Metadata = { title: "Privacy policy", alternates: { canonical: "/privacy" } };
export default async function Page() {
  const { site } = await getCatalog();
  const contact = site.supportEmail || site.supportPhone;
  return <Prose title="Privacy Policy" lead="We collect what we need to make your order and hand it to you." sections={[
    ["What we collect", ["Your name, email and contact number, the designs you save or order, your order notes, and a record of your payments, including any receipts you upload. Only you and our administrators can open those receipts. We never ask for your GCash or Maya login or PIN."]],
    ["What we use it for", ["Making and tracking your order, telling you when it's ready, answering questions, and keeping records of sales. We don't sell your information or use it for advertising."]],
    ["Who else handles it", [`Supabase stores accounts, orders and files. ${ready.payments ? "PayMongo processes payments and receives your name, email, number and the amount. " : ""}${ready.email ? "Brevo sends our emails. " : ""}Render hosts this website.`]],
    ["On your device", ["Your cart and the design you're working on are kept in your browser's storage. When you're logged in, a cookie keeps you signed in and your cart is saved to your account. There are no tracking or advertising cookies."]],
    ["Your choices", [`Under the Data Privacy Act of 2012 you can ask to see, correct or delete your information. We may need to keep records of completed sales.${contact ? ` Write to us at ${contact}.` : " Contact details are in the footer."}`]],
  ]} />;
}
