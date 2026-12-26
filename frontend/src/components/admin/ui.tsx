import { cn } from "@/lib/cn";

export const Panel = ({ title, note, action, children, className }: { title?: string; note?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <section className={cn("rounded-md border border-line bg-white", className)}>
    {title && <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5"><div><h2 className="text-base">{title}</h2>{note && <p className="mt-0.5 text-sm text-muted">{note}</p>}</div>{action}</div>}
    <div className="p-5">{children}</div>
  </section>
);

export function Table({ head, children, empty }: { head: (string | { label: string; right?: boolean })[]; children: React.ReactNode; empty?: string | false }) {
  return (
    <div className="overflow-x-auto rounded-md border border-line bg-white">
      <table className="w-full min-w-[44rem] text-left text-sm [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-2.5">
        <thead className="border-b border-line bg-soft text-muted"><tr>{head.map((h) => { const { label, right } = typeof h === "string" ? { label: h, right: false } : h; return <th key={label} scope="col" className={cn("font-semibold", right && "text-right")}>{label}</th>; })}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty && <p className="px-4 py-10 text-center text-muted">{empty}</p>}
    </div>
  );
}

export function Pager({ page, more, href }: { page: number; more: boolean; href: (p: number) => string }) {
  if (page === 1 && !more) return null;
  const c = "rounded-md border border-line bg-white px-3.5 py-2 text-sm font-semibold text-navy hover:bg-sky";
  return <nav aria-label="Pages" className="mt-4 flex items-center justify-between">{page > 1 ? <a className={c} href={href(page - 1)}>Newer</a> : <span />}<span className="text-sm text-muted">Page {page}</span>{more ? <a className={c} href={href(page + 1)}>Older</a> : <span />}</nav>;
}
