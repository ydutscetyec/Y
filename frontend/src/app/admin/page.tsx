import { Link } from "@/components/ui/link";
import { ToCheck } from "@/components/admin/to-check";
import { Panel } from "@/components/admin/ui";
import { Badge, PageHead } from "@/components/ui/misc";
import { brand } from "@/lib/brand";
import { formatDateTime, peso } from "@/lib/money";
import { requireAdminPage } from "@/lib/server/auth";
import { getCatalog } from "@/lib/server/catalog";
import { sql } from "@/lib/server/db";
import { ready } from "@/lib/server/env";
import { waysOf } from "@/lib/server/ways";
import { ORDER_STATUS, STEPS, type OrderStatus } from "@/lib/status";

export default async function Page() {
  await requireAdminPage();
  const db = sql();
  const [[m], stages, todo, [setup], waiting, catalog] = await Promise.all([
    db`select count(*)::int as orders,
        (select coalesce(sum(amount), 0)::int from payments where status = 'paid') as verified,
        coalesce(sum(greatest(balance, 0)) filter (where status not in ('cancelled', 'completed', 'pending_payment')), 0)::int as outstanding,
        count(*) filter (where status = 'in_production')::int as producing, count(*) filter (where status = 'ready_for_pickup')::int as waiting, count(*) filter (where status = 'completed')::int as completed from orders`,
    db`select status, count(*)::int as n from orders where status <> 'cancelled' group by status`,
    db`select o.id, o.order_number, o.status, o.customer_name, o.created_at, o.total, o.balance, (select sum(quantity)::int from order_items i where i.order_id = o.id) as pieces
        from orders o where status in ('down_payment_received', 'confirmed', 'in_production', 'ready_for_pickup') order by array_position(array['down_payment_received','confirmed','in_production','ready_for_pickup']::text[], status::text), created_at limit 12`,
    db`select (select count(*)::int from products where not price_confirmed and status = 'active') as prices, (select count(*)::int from filament_colors where not is_calibrated) as colors,
        (select count(*)::int from product_models m join products p on p.id = m.product_id where not print_verified and p.status = 'active') as models,
        (select location_name = '' from pickup_settings) as pickup, (select support_email = '' and support_phone = '' from site_settings) as contact`,
    db`select p.id, p.amount, p.method, p.reference, p.created_at, p.order_id, o.order_number, o.customer_name from payments p join orders o on o.id = p.order_id where p.status = 'pending' and p.provider = 'manual' order by p.created_at limit 12`,
    getCatalog(),
  ]);
  const cards = [["Total orders", m.orders], ["Verified payments", peso(m.verified)], ["Outstanding balances", peso(m.outstanding)], ["In production", m.producing], ["Ready for pickup", m.waiting], ["Completed", m.completed]] as const;
  const count = (s: OrderStatus) => stages.find((x) => x.status === s)?.n ?? 0;
  const most = Math.max(1, ...STEPS.map(count));
  const checks = [
    !ready.email && ["Connect email (Brevo). Until then new customers can't confirm their account, and order updates only show on the website.", "/admin/settings"],
    !Object.values(waysOf(catalog)).some(Boolean) && !catalog.payment.inPersonEnabled && ["Add your GCash or Maya number. Customers can't order until there's a way to pay.", "/admin/payments"],
    ready.payments && !ready.livePayments && ["PayMongo is in test mode. No real money moves.", "/admin/payments"],
    setup.prices > 0 && [`Confirm the starting price of ${setup.prices} ${setup.prices === 1 ? "product" : "products"}. ${setup.prices === 1 ? "It" : "They"} can't be ordered until you do.`, "/admin/products"],
    setup.pickup && ["Add your pickup location.", "/admin/pickup"],
    setup.contact && ["Add a support email or phone number.", "/admin/settings"],
    setup.models > 0 && [`${setup.models} ${setup.models === 1 ? "model hasn't" : "models haven't"} been checked with a real print.`, "/admin/products"],
    setup.colors > 0 && [`${setup.colors} colors still use approximate values. Compare them with real filament.`, "/admin/colors"],
    !ready.storage && ["Connect Supabase Storage to keep STL files and upload photos.", "/admin/settings"],
    !ready.generator && ["Connect the model generator to download STL files.", "/admin/settings"],
    brand.logo.temporary && ["Replace the temporary logo (docs/BRANDING.md).", "/"],
  ].filter(Boolean) as [string, string][];
  return (
    <>
      <PageHead title="Overview" />
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line md:grid-cols-3 xl:grid-cols-6">
        {cards.map(([k, v]) => <div key={k} className="bg-white px-5 py-4"><dt className="text-sm text-muted">{k}</dt><dd className="tabular mt-1 font-display text-2xl font-extrabold text-navy">{v}</dd></div>)}
      </dl>
      <ToCheck rows={waiting as never} className="mt-6" />
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[1fr_22rem]">
        <Panel title="Needs work" note="Oldest first within each stage">
          {todo.length ? (
            <ul className="-my-2 divide-y divide-line">{todo.map((o) => { const s = ORDER_STATUS[o.status as OrderStatus]; return (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 py-3 text-sm">
                <div><Link href={`/admin/orders/${o.id}`} className="font-semibold text-blue hover:underline">{o.order_number}</Link> <span className="text-muted">{o.customer_name}, {o.pieces} {o.pieces === 1 ? "piece" : "pieces"}</span><p className="text-xs text-muted">{formatDateTime(o.created_at)}</p></div>
                <div className="tabular flex items-center gap-4">{o.balance > 0 && <span className="text-muted">{peso(o.balance)} owed</span>}<Badge tone={s.tone}>{s.label}</Badge></div>
              </li>); })}</ul>
          ) : <p className="py-6 text-center text-muted">Nothing waiting. Paid orders will show up here.</p>}
        </Panel>
        <div className="grid gap-6">
          <Panel title="Orders by stage">
            <ul className="grid gap-3 text-sm">{STEPS.map((s) => <li key={s}><Link href={`/admin/orders?status=${s}`} className="group block"><span className="flex justify-between"><span className="group-hover:underline">{ORDER_STATUS[s].label}</span><span className="tabular font-semibold">{count(s)}</span></span><span className="mt-1 block h-1.5 rounded-full bg-soft"><span className="block h-full rounded-full bg-blue" style={{ width: `${(count(s) / most) * 100}%` }} /></span></Link></li>)}</ul>
          </Panel>
          {checks.length > 0 && <Panel title="Before you launch"><ul className="grid gap-3 text-sm">{checks.map(([t, href]) => <li key={t}><Link href={href} className="text-ink hover:text-blue hover:underline">{t}</Link></li>)}</ul></Panel>}
        </div>
      </div>
    </>
  );
}
