import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { ActionForm } from "@/components/admin/action-form";
import { ToCheck } from "@/components/admin/to-check";
import { Pager, Panel, Table } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Check, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, Notice, PageHead } from "@/components/ui/misc";
import { formatDateTime, peso } from "@/lib/money";
import { WalletFields } from "@/components/admin/wallet-fields";
import { getCatalog } from "@/lib/server/catalog";
import { savePaymentSettings, saveWallets } from "@/lib/server/admin-actions";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { env, ready } from "@/lib/server/env";
import { KIND, METHOD, PAYMENT_STATUS, paymentLabel } from "@/lib/status";

export const metadata: Metadata = { title: "Payments" };
const SIZE = 30;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdminPage();
  const { status = "", method = "", page: p = "1" } = await searchParams, page = Math.max(1, Number(p) || 1), db = sql();
  const [rows, [s], waiting, { wallets }] = await Promise.all([
    db`select p.*, o.order_number, o.customer_name, o.balance from payments p join orders o on o.id = p.order_id
      where ${status in PAYMENT_STATUS ? db`p.status = ${status}` : db`true`} and ${method in METHOD ? db`p.method = ${method}` : db`true`} order by p.created_at desc limit ${SIZE + 1} offset ${(page - 1) * SIZE}`,
    db`select *, deposit_percent::float as percent from payment_settings`,
    db`select p.id, p.amount, p.method, p.reference, p.created_at, p.order_id, o.order_number, o.customer_name from payments p join orders o on o.id = p.order_id where p.status = 'pending' and p.provider = 'manual' order by p.created_at limit 50`,
    getCatalog({ fresh: true }),
  ]);
  return (
    <>
      <PageHead title="Payments" />
      <ToCheck rows={waiting as never} className="mb-6" />
      <form className="mb-4 flex flex-wrap gap-2.5">
        <Select name="status" defaultValue={status} aria-label="Status" className="h-10 w-auto text-sm"><option value="">All statuses</option>{Object.entries(PAYMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        <Select name="method" defaultValue={method} aria-label="Method" className="h-10 w-auto text-sm"><option value="">All methods</option>{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Button type="submit" variant="outline" size="sm" className="h-10">Filter</Button>
      </form>
      <Table head={["Order", "Date", "Payment", "Status", "Reference", { label: "Amount", right: true }, { label: "Order balance", right: true }]} empty={rows.length === 0 && "No payments here yet."}>
        {rows.slice(0, SIZE).map((x) => { const ps = paymentLabel(x as never); return (
          <tr key={x.id}><td><Link href={`/admin/orders/${x.order_id}`} className="font-semibold text-blue hover:underline">{x.order_number}</Link><p className="text-xs text-muted">{x.customer_name}</p></td><td>{formatDateTime(x.paid_at ?? x.created_at)}</td><td>{KIND[x.kind]}<p className="text-xs text-muted">{METHOD[x.method]}, {x.provider !== "manual" ? "PayMongo" : x.proof_path ? "with a receipt" : "by hand"}</p></td><td><Badge tone={ps.tone}>{ps.label}</Badge></td><td className="max-w-44 break-all text-xs">{x.reference || <span className="text-muted">None</span>}</td><td className="tabular text-right font-semibold">{peso(x.amount)}</td><td className="tabular text-right">{peso(Math.max(0, x.balance))}</td></tr>); })}
      </Table>
      <Pager page={page} more={rows.length > SIZE} href={(n) => `/admin/payments?${new URLSearchParams({ status, method, page: String(n) })}`} />
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-2">
        <Panel title="Your GCash and Maya" note="Customers send the money here, then upload the receipt for you to check.">
          {wallets ? (
            <ActionForm action={saveWallets} submit="Save account details" className="grid gap-6">
              <WalletFields method="gcash" initial={wallets.gcash} canUpload={ready.storage} />
              <WalletFields method="maya" initial={wallets.maya} canUpload={ready.storage} />
            </ActionForm>
          ) : <Notice tone="warn"><b className="font-semibold">One step left in the database.</b> Open Supabase &gt; SQL Editor, paste the contents of <code>database/migrations/0009_payment_proofs.sql</code> and press Run. Then refresh this page.</Notice>}
        </Panel>
        <Panel title="Down payment and methods">
          <ActionForm action={savePaymentSettings} submit="Save payment settings" className="grid gap-5">
            <div className="grid gap-4 sm:grid-cols-2"><Field id="percent" label="Down payment (%)" hint="Applies to new orders only"><Input id="percent" name="percent" type="number" min={1} max={100} step="0.01" defaultValue={s.percent} required /></Field><Field id="minimum" label="Smallest payment (₱)" hint="For very small orders"><Input id="minimum" name="minimum" inputMode="decimal" defaultValue={(s.minimum_online_amount / 100).toFixed(2)} required /></Field></div>
            <div className="grid gap-3"><Check name="gcash" label="GCash" defaultChecked={s.gcash_enabled} /><Check name="maya" label="Maya" defaultChecked={s.maya_enabled} /><Check name="full" label="Let customers pay in full" defaultChecked={s.allow_full_payment} /><Check name="inPerson" label="Let customers pay the down payment in person" hint="The order waits until you record the payment yourself." defaultChecked={s.in_person_enabled} /></div>
            <Field id="instructions" label="In-person instructions" optional><Textarea id="instructions" name="instructions" rows={2} maxLength={400} defaultValue={s.in_person_instructions} /></Field>
          </ActionForm>
        </Panel>
        <Panel title="PayMongo (optional)" note="Takes over for a wallet that has no number saved above.">
          {ready.payments ? <Notice tone={ready.livePayments ? "ok" : "warn"}>{ready.livePayments ? "Live mode. Customers are charged real money." : "Test mode. Payments are simulated until you use a live secret key."}</Notice> : <Notice>Not in use. You can connect it later by setting PAYMONGO_SECRET_KEY and PAYMONGO_WEBHOOK_SECRET on the server.</Notice>}
          <dl className="mt-4 text-sm"><dt className="font-semibold text-navy">Webhook address</dt><dd className="mt-1 break-all rounded-md bg-soft px-3 py-2">{env.siteUrl}/api/webhooks/paymongo</dd><dt className="mt-3 font-semibold text-navy">Event</dt><dd className="mt-1 rounded-md bg-soft px-3 py-2">checkout_session.payment.paid</dd></dl>
        </Panel>
      </div>
    </>
  );
}
