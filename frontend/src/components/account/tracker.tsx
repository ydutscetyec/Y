import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/money";
import { ORDER_STATUS, STEPS, type OrderStatus } from "@/lib/status";

export function Tracker({ status, history }: { status: OrderStatus; history: { to_status: OrderStatus; created_at: string }[] }) {
  if (status === "cancelled") return <p className="rounded-md bg-bad-soft px-4 py-3 text-bad">This order was cancelled{history.at(-1) ? ` on ${formatDateTime(history.at(-1)!.created_at)}` : ""}.</p>;
  const at = STEPS.indexOf(status);
  return (
    <ol className="grid gap-0 md:grid-cols-6">
      {STEPS.map((s, i) => {
        const done = i < at || status === "completed", now = i === at && !done;
        const when = history.findLast((h) => h.to_status === s)?.created_at;
        return (
          <li key={s} aria-current={now ? "step" : undefined} className="relative grid grid-cols-[2rem_1fr] gap-x-3 pb-6 last:pb-0 md:block md:pb-0 md:pr-3">
            {i < STEPS.length - 1 && <span aria-hidden className={cn("absolute left-[0.94rem] top-8 h-[calc(100%-2rem)] w-0.5 md:left-8 md:top-[0.94rem] md:h-0.5 md:w-[calc(100%-2rem)]", i < at || status === "completed" ? "bg-blue" : "bg-line")} />}
            <span className={cn("relative z-10 grid size-8 place-items-center rounded-[7px] text-sm font-bold transition-colors duration-200", done ? "bg-blue text-white" : now ? "bg-white text-blue shadow-[inset_0_0_0_2.5px_var(--color-blue)]" : "bg-soft text-faint")}>{done ? <Check className="size-4" strokeWidth={3} aria-hidden /> : i + 1}</span>
            <div className="md:mt-2.5"><p className={cn("text-sm font-semibold leading-snug", done || now ? "text-navy" : "text-muted")}>{ORDER_STATUS[s].label}</p>{when && (done || now) && <p className="mt-0.5 text-xs text-muted">{formatDateTime(when)}</p>}</div>
          </li>
        );
      })}
    </ol>
  );
}
