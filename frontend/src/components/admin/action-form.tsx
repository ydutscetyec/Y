"use client";

import { unstable_rethrow } from "next/navigation";
import { startTransition, useActionState, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/form-state";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

/** Saves through a server action and reports the result as a toast. Keeps what was typed if it fails. */
export function ActionForm({ action, submit, children, className, variant = "primary", size = "md", confirm, footer, reset }: {
  action: Action; submit: string; children?: React.ReactNode; className?: string; variant?: "primary" | "outline" | "danger" | "quiet"; size?: "sm" | "md"; confirm?: string; footer?: React.ReactNode; reset?: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  // Report from inside the action, not an effect: saving often re-renders this form away.
  const [, run, busy] = useActionState(async (prev: FormState, data: FormData) => {
    const next = await action(prev, data).catch((e): FormState => {
      unstable_rethrow(e); // redirects travel as errors
      return { error: "That didn't go through. The website may have just been updated: refresh this page and try again." };
    });
    if (next.message) { toast.success(next.message); if (reset) form.current?.reset(); }
    if (next.error) toast.error(next.error, { duration: 7000 });
    return next;
  }, {});
  return (
    <form ref={form} className={className}
      onSubmit={(e) => {
        e.preventDefault(); // React clears uncontrolled fields after a form action; submitting by hand keeps them
        if (confirm && !window.confirm(confirm)) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => run(data));
      }}>
      {children}
      <div className="flex flex-wrap items-center gap-3"><Button type="submit" variant={variant} size={size} loading={busy}>{submit}</Button>{footer}</div>
    </form>
  );
}
