"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/server/auth-actions";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

/** Saves through a server action and reports the result as a toast. Keeps what was typed if it fails. */
export function ActionForm({ action, submit, children, className, variant = "primary", size = "md", confirm, footer, reset }: {
  action: Action; submit: string; children?: React.ReactNode; className?: string; variant?: "primary" | "outline" | "danger" | "quiet"; size?: "sm" | "md"; confirm?: string; footer?: React.ReactNode; reset?: boolean;
}) {
  const [state, run, busy] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.message) { toast.success(state.message); if (reset) form.current?.reset(); }
    if (state.error) toast.error(state.error, { duration: 7000 });
  }, [state, reset]);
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
