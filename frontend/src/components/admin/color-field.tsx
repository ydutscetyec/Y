"use client";

import { useState } from "react";
import { Field, Input } from "@/components/ui/form";

export function ColorField({ id, initial }: { id: string; initial: string }) {
  const [hex, setHex] = useState(initial);
  const ok = /^#[0-9A-Fa-f]{6}$/.test(hex);
  return (
    <Field id={id} label="Value">
      <div className="flex gap-2">
        <input type="color" aria-label="Pick a color" value={ok ? hex : "#cccccc"} onChange={(e) => setHex(e.target.value.toUpperCase())} className="h-10 w-14 cursor-pointer rounded-md border border-line bg-white p-1" />
        <Input id={id} name="hex" className="tabular h-10 text-sm" value={hex} onChange={(e) => setHex(e.target.value)} aria-invalid={!ok || undefined} required />
      </div>
    </Field>
  );
}
