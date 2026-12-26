import { cn } from "@/lib/cn";

const field =
  "w-full rounded-md border border-line bg-white px-3.5 text-base text-ink transition-[border-color,box-shadow] duration-150 placeholder:text-faint hover:border-faint/70 focus:border-blue focus:shadow-[0_0_0_3px_var(--color-sky)] focus:outline-none disabled:bg-soft disabled:text-muted aria-invalid:border-bad";

export const Input = ({ className, ...p }: React.ComponentProps<"input">) => <input className={cn(field, "h-11", className)} {...p} />;
export const Textarea = ({ className, ...p }: React.ComponentProps<"textarea">) => <textarea className={cn(field, "min-h-24 py-2.5", className)} {...p} />;
export const Select = ({ className, ...p }: React.ComponentProps<"select">) => <select className={cn(field, "h-11 pr-8", className)} {...p} />;

interface FieldProps { label: string; id: string; hint?: React.ReactNode; error?: string | null; children: React.ReactNode; className?: string; optional?: boolean }
export function Field({ label, id, hint, error, children, className, optional }: FieldProps) {
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-semibold text-navy">
        {label}
        {optional && <span className="font-normal text-muted"> (optional)</span>}
      </label>
      {children}
      {error ? <p id={`${id}-note`} role="alert" className="text-sm text-bad">{error}</p> : hint ? <p id={`${id}-note`} className="text-sm text-muted">{hint}</p> : null}
    </div>
  );
}

export function Check({ label, hint, ...p }: React.ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-blue)]" {...p} />
      <span className="text-[0.95rem]"><span className="font-medium text-ink">{label}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
    </label>
  );
}
