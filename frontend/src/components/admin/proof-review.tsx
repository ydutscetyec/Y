"use client";

import { useState } from "react";
import { Check, Field, Input, Textarea } from "@/components/ui/form";
import { Notice } from "@/components/ui/misc";
import { peso } from "@/lib/money";
import { reviewProof } from "@/lib/server/admin-actions";
import { METHOD } from "@/lib/status";
import { ActionForm } from "./action-form";
import { Panel } from "./ui";

const REASONS = ["We can't find this payment in our account.", "The amount doesn't match your order.", "The receipt is too blurry to read.", "The reference number doesn't match the receipt."];

/** The receipt next to the two things you can do with it. */
export function ProofReview({ proof, balance, customer, twin }: { proof: { id: string; amount: number; method: string; reference: string; at: string }; balance: number; customer: string; twin: string | null }) {
  const [reject, setReject] = useState(false), [reason, setReason] = useState("");
  const app = METHOD[proof.method], src = `/api/payments/${proof.id}/proof`;
  return (
    <Panel title="Receipt to check" note={`${customer} sent this ${proof.at}`} className="mb-6 border-blue">
      <div className="grid gap-6 md:grid-cols-[minmax(0,17rem)_1fr]">
        <a href={src} target="_blank" rel="noreferrer" className="block self-start rounded-md bg-soft p-2 text-center text-sm font-semibold text-blue hover:underline">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={`Receipt from ${customer}`} className="mx-auto mb-2 max-h-96 w-auto rounded-[5px]" />Open full size
        </a>
        <div className="grid content-start gap-5">
          {twin && <Notice tone="bad">This reference number was already used for {twin}. It may be the same receipt sent twice.</Notice>}
          <Notice>Open your {app} app and look for {peso(proof.amount)} with reference {proof.reference}. A screenshot can be edited, so go by what your account shows.</Notice>
          {!reject ? (
            <>
              <ActionForm key="approve" action={reviewProof} submit="Approve payment" className="grid gap-4" footer={<button type="button" onClick={() => setReject(true)} className="rounded-md px-3 py-2 text-sm font-semibold text-bad hover:bg-bad-soft">Reject instead</button>}>
                <input type="hidden" name="id" value={proof.id} /><input type="hidden" name="decision" value="approve" />
                <div className="grid gap-3 sm:grid-cols-2"><Field id="received" label="Amount received (₱)" hint={`${peso(balance)} is still owed on this order`}><Input id="received" name="amount" inputMode="decimal" required defaultValue={(proof.amount / 100).toFixed(2)} /></Field><Field id="proof-reference" label="Reference number"><Input id="proof-reference" name="reference" required maxLength={80} defaultValue={proof.reference} /></Field></div>
                <Check name="seen" label={`I can see this money in my ${app} account`} />
              </ActionForm>
            </>
          ) : (
            <ActionForm key="reject" action={reviewProof} submit="Reject and tell the customer" variant="danger" className="grid gap-4" footer={<button type="button" onClick={() => setReject(false)} className="rounded-md px-3 py-2 text-sm font-semibold text-muted hover:bg-soft">Back</button>}>
              <input type="hidden" name="id" value={proof.id} /><input type="hidden" name="decision" value="reject" />
              <div className="flex flex-wrap gap-2">{REASONS.map((r) => <button key={r} type="button" onClick={() => setReason(r)} aria-pressed={reason === r} className="rounded-md border border-line px-3 py-1.5 text-left text-sm text-navy hover:border-blue aria-pressed:border-blue aria-pressed:bg-sky">{r}</button>)}</div>
              <Field id="reason" label="What the customer will read"><Textarea id="reason" name="reason" rows={2} maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            </ActionForm>
          )}
        </div>
      </div>
    </Panel>
  );
}
