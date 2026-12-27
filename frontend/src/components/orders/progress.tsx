import { cn } from "@/lib/cn";
import { ORDER_STATUS, STEPS, type OrderStatus } from "@/lib/status";

/** The order's way from payment to pickup in one line. The order's own page shows the dates. */
export function Progress({ status }: { status: OrderStatus }) {
  const at = STEPS.indexOf(status), next = STEPS[at + 1];
  return (
    <div>
      <div role="img" aria-label={`Step ${at + 1} of ${STEPS.length}: ${ORDER_STATUS[status].label}`} className="flex gap-1.5">
        {STEPS.map((s, i) => <span key={s} className={cn("h-2 flex-1 rounded-full", i < at || status === "completed" ? "bg-blue" : i === at ? (status === "ready_for_pickup" ? "bg-ok" : "bg-blue") : "bg-line")} />)}
      </div>
      <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm"><span className="font-semibold text-navy">{ORDER_STATUS[status].label}</span>{next && <span className="text-muted">Next: {ORDER_STATUS[next].label}</span>}</p>
    </div>
  );
}
