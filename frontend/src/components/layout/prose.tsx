export function Prose({ title, lead, sections }: { title: string; lead?: string; sections: [string, string[]][] }) {
  return (
    <div className="wrap py-14 lg:py-20">
      <div className="max-w-[68ch]">
        <h1 className="text-h1">{title}</h1>
        {lead && <p className="mt-4 text-lead text-muted">{lead}</p>}
        {sections.map(([h, ps]) => <section key={h} className="mt-10"><h2 className="text-h3">{h}</h2>{ps.map((p) => <p key={p} className="mt-2.5 leading-relaxed text-muted">{p}</p>)}</section>)}
      </div>
    </div>
  );
}
