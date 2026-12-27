"use client";

import { Boxes, ClipboardList, ExternalLink, LayoutDashboard, MapPin, Menu, Palette, ScrollText, Settings, SlidersHorizontal, Tags, Users, Wallet } from "lucide-react";
import { Link } from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { SignOutButton } from "@/components/auth/forms";
import { Logo } from "@/components/ui/logo";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";

const LINKS = [
  ["/admin", "Overview", LayoutDashboard], ["/admin/orders", "Orders", ClipboardList], ["/admin/products", "Products", Boxes], ["/admin/categories", "Categories", Tags],
  ["/admin/options", "Customization Options", SlidersHorizontal], ["/admin/colors", "Colors", Palette], ["/admin/customers", "Customers", Users], ["/admin/payments", "Payments", Wallet],
  ["/admin/pickup", "Pickup Settings", MapPin], ["/admin/settings", "Website Settings", Settings], ["/admin/activity", "Activity Log", ScrollText],
] as const;

function Links({ onNavigate, toCheck }: { onNavigate?: () => void; toCheck: number }) {
  const path = usePathname();
  return (
    <ul className="grid gap-0.5">
      {LINKS.map(([href, label, Icon]) => {
        const on = href === "/admin" ? path === href : path.startsWith(href);
        return <li key={href}><Link href={href} onClick={onNavigate} aria-current={on ? "page" : undefined} className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150", on ? "bg-white text-navy" : "text-white/80 hover:bg-white/10 hover:text-white")}><Icon className="size-4 shrink-0" aria-hidden />{label}{href === "/admin/payments" && toCheck > 0 && <span className="tabular ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-[#c62f35] px-1.5 text-xs font-bold text-white">{toCheck}<span className="sr-only"> to check</span></span>}</Link></li>;
      })}
    </ul>
  );
}
const foot = "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white";

export function AdminNav({ name, toCheck }: { name: string; toCheck: number }) {
  const [open, setOpen] = useState(false);
  const extra = <><Link href="/" className={foot}><ExternalLink className="size-4" aria-hidden />View website</Link><SignOutButton className={cn(foot, "w-full")} /></>;
  return (
    <>
      <aside className="on-dark sticky top-0 hidden h-dvh w-60 shrink-0 flex-col overflow-y-auto bg-deep p-4 lg:flex">
        <Link href="/admin" className="mb-6 px-2 pt-1"><Logo dark height={29} /></Link>
        <nav aria-label="Admin"><Links toCheck={toCheck} /></nav>
        <div className="mt-auto border-t border-white/15 pt-3"><p className="truncate px-3 pb-1 text-xs text-white/60">{name}</p>{extra}</div>
      </aside>
      <div className="on-dark sticky top-0 z-30 flex h-14 items-center gap-3 bg-deep px-4 text-white lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="-ml-2 grid size-10 place-items-center rounded-md hover:bg-white/10"><Menu className="size-5" /></button><Logo dark height={27} />
      </div>
      <Sheet open={open} onOpenChange={setOpen} title="Admin" side="left"><div className="on-dark min-h-full bg-deep p-4"><nav aria-label="Admin mobile"><Links toCheck={toCheck} onNavigate={() => setOpen(false)} /></nav><div className="mt-4 border-t border-white/15 pt-3">{extra}</div></div></Sheet>
    </>
  );
}
