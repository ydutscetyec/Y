"use client";

import { useState } from "react";
import { Field, Input } from "@/components/ui/form";
import type { WalletDetails } from "@/lib/catalog/types";
import { METHOD } from "@/lib/status";
import { PhotoButton } from "./editors";

export function WalletFields({ method, initial, canUpload }: { method: "gcash" | "maya"; initial: WalletDetails; canUpload: boolean }) {
  const [qr, setQr] = useState(initial.qr || undefined), app = METHOD[method];
  return (
    <fieldset className="grid gap-4 border-b border-line pb-6">
      <legend className="mb-3 font-display font-bold text-navy">{app}</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${method}-number`} label={`${app} number`} hint={`Leave empty if you don't use ${app}`}><Input id={`${method}-number`} name={`${method}-number`} type="tel" inputMode="tel" autoComplete="off" maxLength={20} defaultValue={initial.number} placeholder="0917 123 4567" /></Field>
        <Field id={`${method}-name`} label="Account name" hint={`As ${app} shows it to the sender`}><Input id={`${method}-name`} name={`${method}-name`} autoComplete="off" maxLength={120} defaultValue={initial.name} /></Field>
      </div>
      <div className="flex items-center gap-3 text-sm"><PhotoButton url={qr} onChange={setQr} canUpload={canUpload} label={`the ${app} QR code`} /><span><b className="block font-semibold text-navy">QR code <span className="font-normal text-muted">(optional)</span></b><span className="text-muted">Save it from {app} and upload the picture. Customers can scan it instead of typing the number.</span></span></div>
      <input type="hidden" name={`${method}-qr`} value={qr ?? ""} />
    </fieldset>
  );
}
