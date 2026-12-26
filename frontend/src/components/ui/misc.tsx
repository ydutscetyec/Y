import { CircleAlert, Info } from "lucide-react";
import { cn } from "@/lib/cn";

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn("animate-pulse rounded-md bg-line/60", className)} />;

export function Notice({ tone = "info", children, className }: { tone?: "info" | "warn" | "bad" | "ok"; children: React.ReactNode; className?: string }) {
  const Icon = tone === "info" || tone === "ok" ? Info : CircleAlert;
  const tones = { info: "bg-sky text-navy", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad", ok: "bg-ok-soft text-ok" };
  return (
    <div role={tone === "bad" ? "alert" : undefined} className={cn("flex gap-2.5 rounded-md px-3.5 py-3 text-sm leading-relaxed", tones[tone], className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Empty({ title, children, action, art }: { title: string; children?: React.ReactNode; action?: React.ReactNode; art?: React.ReactNode }) {
  return (
    <div className="grid justify-items-center gap-4 rounded-lg bg-soft px-6 py-14 text-center">
      {art}
      <h2 className="text-h3">{title}</h2>
      {children && <p className="max-w-[46ch] text-muted">{children}</p>}
      {action}
    </div>
  );
}

const TONES = {
  neutral: "bg-soft text-muted", blue: "bg-sky text-blue", ok: "bg-ok-soft text-ok", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad",
};
export const Badge = ({ tone = "neutral", children, className }: { tone?: keyof typeof TONES; children: React.ReactNode; className?: string }) => (
  <span className={cn("inline-flex items-center rounded-sm px-2 py-0.5 text-[0.8rem] font-semibold", TONES[tone], className)}>{children}</span>
);

export function PageHead({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-h2">{title}</h1>{children && <p className="mt-1.5 max-w-[60ch] text-muted">{children}</p>}</div>
      {action}
    </div>
  );
}
