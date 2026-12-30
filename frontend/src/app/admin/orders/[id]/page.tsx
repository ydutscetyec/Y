import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/admin/action-form";
import { ModelFiles } from "@/components/admin/model-files";
import { Panel } from "@/components/admin/ui";
import { OrderItemRow } from "@/components/account/order-item";
import { Tracker } from "@/components/account/tracker";
import { Check, Field, Input, Select } from "@/components/ui/form";
import { Badge, Notice } from "@/components/ui/misc";
import { formatDateTime, peso } from "@/lib/money";
import { ProofReview } from "@/components/admin/proof-review";
import { markRefunded, recordPayment, setOrderStatus } from "@/lib/server/admin-actions";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { ready } from "@/lib/server/env";
import type { ModelManifest } from "@/lib/server/generator";
import { cleanReference, sameReference } from "@/lib/server/proofs";
import { KIND, METHOD, NEXT, ORDER_STATUS, paymentLabel, type OrderStatus } from "@/lib/status";

export const metadata: Metadata = { title: "Order" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = sql();
  const [[o], items, payments, history] = await Promise.all([
    db`select * from orders where id = ${id}`, db`select * from order_items where order_id = ${id} order by position`,
    db`select p.*, a.email as recorded_by_email from payments p left join profiles a on a.id = p.recorded_by where p.order_id = ${id} order by p.created_at desc`,
    db`select h.*, a.email as actor from order_status_history h left join profiles a on a.id = h.actor_id where h.order_id = ${id} order by h.id`,
  ]);
  if (!o) notFound();
  const status = o.status as OrderStatus, s = ORDER_STATUS[status], next = NEXT[status];
  const closed = ["cancelled", "completed"].includes(status);
  const proof = payments.find((p) => p.status === "pending" && p.provider === "manual");
  const twin = proof && (await sameReference(proof.method, cleanReference(proof.reference), proof.id));
  const verb: Partial<Record<OrderStatus, string>> = { confirmed: status === "in_production" ? "Move back to Confirmed" : "Confirm order", in_production: status === "ready_for_pickup" ? "Move back to In Production" : "Start production", ready_for_pickup: "Mark ready for pickup", completed: "Record pickup", cancelled: "Cancel order" };
  return (
    <>
      <Link href="/admin/orders" className="text-sm font-medium text-muted hover:text-navy hover:underline">All orders</Link>
      <div className="mb-6 mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-2"><h1 className="text-h2">{o.order_number}</h1><Badge tone={s.tone}>{s.label}</Badge><span className="text-sm text-muted">{formatDateTime(o.created_at)}</span></div>
      {proof && <ProofReview proof={{ id: proof.id, amount: proof.amount, method: proof.method, reference: proof.reference, at: formatDateTime(proof.created_at) }} balance={o.balance} customer={o.customer_name} twin={twin?.order_number ?? null} />}
      <Panel className="mb-6"><Tracker status={status} history={history as never} /></Panel>
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_23rem]">
        <div className="grid gap-6">
          <Panel title="Items">
            <ul className="-my-5 divide-y divide-line">{items.map((i) => <OrderItemRow key={i.id} item={i as never}>{i.snapshot.generator === "preset" ? <p className="mt-3 text-sm text-muted">Print this one from your own file. There&apos;s no STL to generate.</p> : <ModelFiles twoColor={i.snapshot.generator === "roll-on-holder" ? "holder" : i.snapshot.generator !== "name-keychain" && i.snapshot.design.text ? "keys" : null} item={i.id} models={i.models as ModelManifest | null} generatedAt={i.models_generated_at} generator={ready.generator} storage={ready.storage} />}</OrderItemRow>)}</ul>
          </Panel>
          <Panel title="Payments">
            {payments.length ? <ul className="-my-3 divide-y divide-line text-sm">{payments.map((p) => { const ps = paymentLabel(p as never); return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3.5">
                <div className="min-w-0"><p className="font-semibold text-navy">{KIND[p.kind]} <span className="font-normal text-muted">by {METHOD[p.method]}{p.provider !== "manual" ? ", PayMongo" : p.proof_path ? ", with a receipt" : ", recorded by hand"}</span></p>
                  <p className="break-all text-xs text-muted">{formatDateTime(p.paid_at ?? p.created_at)}{p.reference && `, ref. ${p.reference}`}{p.recorded_by_email && `, by ${p.recorded_by_email}`}{p.failure_reason && `, ${p.failure_reason}`}{p.proof_path && <>, <a href={`/api/payments/${p.id}/proof`} target="_blank" rel="noreferrer" className="font-medium text-blue hover:underline">see receipt</a></>}</p></div>
                <div className="flex items-center gap-3"><Badge tone={ps.tone}>{ps.label}</Badge><span className="tabular font-semibold">{peso(p.amount)}</span>
                  {p.status === "paid" && !closed && <ActionForm action={markRefunded} submit="Mark refunded" variant="quiet" size="sm" confirm={`Only do this after returning ${peso(p.amount)} yourself. This records it; it doesn't send money.`}><input type="hidden" name="id" value={p.id} /></ActionForm>}</div>
              </li>); })}</ul> : <p className="text-sm text-muted">No payments yet.</p>}
          </Panel>
          <Panel title="History"><ol className="grid gap-2.5 text-sm">{history.map((h) => <li key={h.id} className="flex flex-wrap justify-between gap-x-5"><span><b className="font-semibold text-navy">{ORDER_STATUS[h.to_status as OrderStatus].label}</b>{h.note && <span className="text-muted">: {h.note}</span>}</span><span className="text-muted">{formatDateTime(h.created_at)}{h.actor && `, ${h.actor}`}</span></li>)}</ol></Panel>
        </div>
        <div className="grid gap-6">
          <Panel title="Next step">
            {next.length === 0 ? <p className="text-sm text-muted">{status === "completed" ? `Picked up ${o.picked_up_at ? formatDateTime(o.picked_up_at) : ""}.` : "This order is closed."}</p> : (
              <div className="grid gap-4">
                {status === "pending_payment" && <Notice>{proof ? "Check the receipt at the top of this page. Approving it moves the order forward." : "This order moves forward by itself when you approve a receipt, or when you record a down payment below."}</Notice>}
                {status === "ready_for_pickup" && o.balance > 0 && <Notice tone="warn">{peso(o.balance)} is still owed. Record it before handing the order over.</Notice>}
                {next.filter((n) => n !== "cancelled").map((n, i) => (
                  <ActionForm key={n} action={setOrderStatus} submit={verb[n] ?? n} variant={i === 0 ? "primary" : "outline"} className="grid gap-3">
                    <input type="hidden" name="id" value={o.id} /><input type="hidden" name="to" value={n} />
                    {i === 0 && <Field id={`note-${n}`} label="Message to the customer" optional><Input id={`note-${n}`} name="note" maxLength={300} placeholder={ORDER_STATUS[n].note} /></Field>}
                  </ActionForm>
                ))}
                {next.includes("cancelled") && <ActionForm action={setOrderStatus} submit="Cancel order" variant="quiet" size="sm" confirm={`Cancel ${o.order_number}? This can't be undone.${o.amount_paid > 0 ? ` ${peso(o.amount_paid)} was already paid and needs refunding separately.` : ""}`}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="to" value="cancelled" /></ActionForm>}
              </div>
            )}
          </Panel>
          <Panel title="Balance">
            <dl className="tabular grid gap-2 text-sm"><div className="flex justify-between"><dt className="text-muted">Total</dt><dd>{peso(o.total)}</dd></div><div className="flex justify-between"><dt className="text-muted">Down payment ({Number(o.deposit_percent)}%)</dt><dd>{peso(o.deposit_due)}</dd></div><div className="flex justify-between"><dt className="text-muted">Paid</dt><dd>{peso(o.amount_paid)}</dd></div>{status !== "cancelled" && <div className="flex justify-between border-t border-line pt-2 font-semibold text-navy"><dt>Still owed</dt><dd>{peso(Math.max(0, o.balance))}</dd></div>}</dl>
            {o.balance > 0 && !closed && !proof && (
              <ActionForm action={recordPayment} submit="Record payment" variant="outline" className="mt-5 grid gap-4 border-t border-line pt-5">
                <input type="hidden" name="id" value={o.id} />
                <div className="grid grid-cols-2 gap-3"><Field id="amount" label="Amount (₱)"><Input key={o.balance} id="amount" name="amount" inputMode="decimal" required defaultValue={((o.amount_paid >= o.deposit_due ? o.balance : o.deposit_due - o.amount_paid) / 100).toFixed(2)} /></Field><Field id="method" label="Received by"><Select id="method" name="method"><option value="cash">Cash</option><option value="gcash">GCash</option><option value="maya">Maya</option></Select></Field></div>
                <Field id="reference" label="Reference number" hint="Needed for GCash and Maya"><Input id="reference" name="reference" maxLength={80} /></Field>
                <Check name="seen" label="I've received this money" />
              </ActionForm>
            )}
          </Panel>
          <Panel title="Customer"><dl className="grid gap-1 text-sm"><dd className="font-semibold">{o.customer_name}</dd><dd><a className="text-blue hover:underline" href={`tel:${o.customer_phone}`}>{o.customer_phone}</a></dd><dd><a className="break-all text-blue hover:underline" href={`mailto:${o.customer_email}`}>{o.customer_email}</a></dd>{o.notes && <dd className="mt-2 whitespace-pre-line rounded-md bg-soft p-3">{o.notes}</dd>}</dl></Panel>
        </div>
      </div>
    </>
  );
}
