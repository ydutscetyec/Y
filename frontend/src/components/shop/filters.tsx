"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Input, Select } from "@/components/ui/form";
import type { Category } from "@/lib/catalog/types";
import { cn } from "@/lib/cn";

/** Filters live in the address, so a filtered page can be shared or reopened. */
export function ShopFilters({ categories, count }: { categories: Category[]; count: number }) {
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  const [busy, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    startTransition(() => router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };
  useEffect(() => setQ(params.get("q") ?? ""), [params]);
  useEffect(() => {
    if (q.trim() === (params.get("q") ?? "")) return;
    const t = setTimeout(() => set({ q: q.trim() }), 300);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const category = params.get("category") ?? "";
  return (
    <div className="mb-10 mt-9 border-b border-line pb-6">
      <nav aria-label="Categories" className="-mx-1 mb-6 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {[{ slug: "", name: "All Products" }, ...categories].map((c) => (
          <button key={c.slug} type="button" aria-pressed={c.slug === category} onClick={() => set({ category: c.slug })}
            className={cn("whitespace-nowrap rounded-md px-4 py-2 text-[0.95rem] font-semibold transition-colors duration-150", c.slug === category ? "bg-navy text-white" : "bg-soft text-navy hover:bg-sky")}>{c.name}</button>
        ))}
      </nav>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" aria-label="Search products" className="pl-10" />
        </div>
        <Select aria-label="Price" className="w-auto flex-1 sm:flex-none" value={`${params.get("min") ?? ""}-${params.get("max") ?? ""}`} onChange={(e) => { const [min, max] = e.target.value.split("-"); set({ min, max }); }}>
          <option value="-">Any price</option><option value="-50">Up to ₱50</option><option value="50-150">₱50 to ₱150</option><option value="150-">₱150 and up</option>
        </Select>
        <Select aria-label="Sort by" className="w-auto flex-1 sm:flex-none" value={params.get("sort") ?? ""} onChange={(e) => set({ sort: e.target.value })}>
          <option value="">Featured</option><option value="price-asc">Price, low to high</option><option value="price-desc">Price, high to low</option><option value="name">Name</option>
        </Select>
        <label className="flex h-11 items-center gap-2.5 text-[0.95rem]"><input type="checkbox" className="size-5 accent-[var(--color-blue)]" checked={params.get("available") === "1"} onChange={(e) => set({ available: e.target.checked ? "1" : "" })} />Available now</label>
        <p className="ml-auto text-sm text-muted" aria-live="polite">{busy ? "Updating" : `${count} ${count === 1 ? "product" : "products"}`}</p>
      </div>
    </div>
  );
}
