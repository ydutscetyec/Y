"use client";

import { Link } from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const LINKS = [["/account", "Overview"], ["/orders", "My Orders"], ["/account/payments", "Payment History"], ["/account/designs", "Saved Designs"], ["/account/profile", "Profile"]];
export function AccountNav() {
  const path = usePathname();
  return (
    <nav aria-label="Account" className="-mx-1 overflow-x-auto px-1">
      <ul className="flex gap-1 lg:grid">
        {LINKS.map(([href, label]) => {
          const on = href === "/account" ? path === href : path.startsWith(href) || (href === "/orders" && path.startsWith("/account/orders"));
          return <li key={href}><Link href={href} aria-current={on ? "page" : undefined} className={cn("block whitespace-nowrap rounded-md px-3.5 py-2.5 text-[0.95rem] font-medium transition-colors duration-150", on ? "bg-sky font-semibold text-navy" : "text-muted hover:bg-soft hover:text-navy")}>{label}</Link></li>;
        })}
      </ul>
    </nav>
  );
}
