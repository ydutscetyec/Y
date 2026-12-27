"use client";

import { Menu, Search, ShoppingBag, User } from "lucide-react";
import dynamic from "next/dynamic";
import { Link } from "@/components/ui/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/form";
import { Logo } from "@/components/ui/logo";
import { Sheet } from "@/components/ui/sheet";
import { useCart, useMounted } from "@/lib/cart/store";
import { cn } from "@/lib/cn";
import { useCatalog } from "./catalog-context";
import { useSession } from "./session";

// draws every design in the cart, so its code loads the first time it is opened
const CartDrawer = dynamic(() => import("@/components/cart/cart-drawer").then((m) => m.CartDrawer), { ssr: false });

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/shop", label: "Shop" },
  { href: "/customize", label: "Customize" },
  { href: "/orders", label: "My Orders" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/about", label: "About" },
];
const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path === href || (href === "/orders" && path.startsWith("/account/orders")) || path.startsWith(`${href}/`) || (href === "/shop" && path.startsWith("/product/")));

function SearchBox({ onDone }: { onDone: () => void }) {
  const { products } = useCatalog();
  const router = useRouter();
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = products.filter((p) => words.every((w) => `${p.name} ${p.shortDescription} ${p.category}`.toLowerCase().includes(w)));
  return (
    <form className="grid gap-4 p-5" onSubmit={(e) => { e.preventDefault(); router.push(`/shop?q=${encodeURIComponent(q.trim())}`); onDone(); }}>
      <Input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" aria-label="Search products" />
      <ul className="divide-y divide-line">
        {hits.map((p) => (
          <li key={p.slug}><Link href={`/product/${p.slug}`} onClick={onDone} className="block py-3 hover:text-blue"><span className="font-semibold text-navy">{p.name}</span><span className="block text-sm text-muted">{p.shortDescription}</span></Link></li>
        ))}
        {hits.length === 0 && <li className="py-3 text-muted">No product matches &ldquo;{q}&rdquo;.</li>}
      </ul>
    </form>
  );
}

const News = ({ n, className }: { n: number; className?: string }) => (
  <span className={cn("tabular grid h-5 min-w-5 place-items-center rounded-full bg-[#c62f35] px-1 text-xs font-bold text-white", className)}>{n > 9 ? "9+" : n}<span className="sr-only"> new</span></span>
);

export function Header() {
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const { user, updates } = useSession();
  const news = updates?.unread ?? 0;
  const mounted = useMounted();
  const count = useCart((s) => s.lines.reduce((n, l) => n + l.quantity, 0));
  const { open, setOpen } = useCart();
  const [drawer, setDrawer] = useState(false);
  if (open && !drawer) setDrawer(true);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 24);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  const dark = path === "/" && !scrolled;
  const icon = cn("relative grid size-11 place-items-center rounded-md transition-colors duration-150", dark ? "text-white hover:bg-white/10" : "text-navy hover:bg-sky");
  const account = user ? (user.isAdmin ? "/admin" : "/account") : `/login${path === "/" || path.startsWith("/login") ? "" : `?next=${encodeURIComponent(path)}`}`;

  return (
    <header className={cn("sticky top-0 z-40 transition-[background-color,box-shadow] duration-200", dark ? "on-dark bg-deep" : "bg-white", scrolled && "shadow-[0_1px_0_var(--color-line)]")}>
      <div className="wrap grid h-17 grid-cols-[1fr_auto] items-center gap-4 lg:grid-cols-[1fr_auto_1fr]">
        <div className="flex items-center gap-1">
          <button type="button" className={cn(icon, "-ml-3 lg:hidden")} aria-label={news ? `Open menu, ${news} order ${news === 1 ? "update" : "updates"}` : "Open menu"} onClick={() => setMenu(true)}><Menu className="size-5.5" />{news > 0 && <span aria-hidden className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-[#e5484d] ring-2 ring-white" />}</button>
          <Link href="/" className="rounded-sm" aria-label="Y Technologies, home"><Logo dark={dark} height={33} /></Link>
        </div>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex gap-1">
            {LINKS.map((l) => {
              const on = isActive(path, l.href);
              return (
                <li key={l.href}>
                  <Link href={l.href} aria-current={on ? "page" : undefined}
                    className={cn("relative block rounded-md px-3.5 py-2 text-[0.95rem] font-medium transition-colors duration-150", dark ? "text-white/85 hover:text-white" : "text-ink hover:text-blue",
                      on && "font-semibold after:absolute after:inset-x-3.5 after:bottom-0.5 after:h-[3px] after:rounded-full after:bg-current", on && (dark ? "text-white" : "text-navy"))}>
                    {l.label}{l.href === "/orders" && news > 0 && <News n={news} className="absolute -right-0.5 top-0" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="-mr-2.5 flex items-center justify-end">
          <button type="button" className={icon} aria-label="Search" onClick={() => setSearch(true)}><Search className="size-5" /></button>
          <Link href={account} className={cn(icon, "w-auto min-w-11 px-2.5 sm:flex sm:gap-2")} aria-label={user ? "Your account" : "Log in"}>
            <User className="size-5" /><span className="hidden text-[0.95rem] font-medium sm:inline">{user ? (user.isAdmin ? "Admin" : "Account") : "Log in"}</span>
          </Link>
          <button type="button" className={icon} aria-label={`Cart, ${mounted ? count : 0} items`} onClick={() => setOpen(true)}>
            <ShoppingBag className="size-5" />
            {mounted && count > 0 && <span key={count} className={cn("tabular absolute right-0.5 top-0.5 grid h-5 min-w-5 animate-[fade_200ms] place-items-center rounded-full px-1 text-xs font-bold", dark ? "bg-white text-navy" : "bg-blue text-white")}>{count}</span>}
          </button>
        </div>
      </div>
      <Sheet open={menu} onOpenChange={setMenu} title="Menu" side="left">
        <nav aria-label="Mobile"><ul className="p-3">
          {LINKS.map((l) => (
            <li key={l.href}><Link href={l.href} onClick={() => setMenu(false)} aria-current={isActive(path, l.href) ? "page" : undefined} className="block rounded-md px-3 py-3.5 font-display text-xl font-bold text-navy hover:bg-sky aria-[current=page]:bg-sky">{l.label}{l.href === "/orders" && news > 0 && <News n={news} className="ml-2 inline-grid align-middle" />}</Link></li>
          ))}
        </ul></nav>
      </Sheet>
      <Sheet open={search} onOpenChange={setSearch} title="Search" side="center"><SearchBox onDone={() => setSearch(false)} /></Sheet>
      {drawer && <CartDrawer />}
    </header>
  );
}
