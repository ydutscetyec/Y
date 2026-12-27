"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useCart, type CartLine } from "@/lib/cart/store";
import type { Updates } from "@/lib/updates";

export interface ClientUser { id: string; name: string; email: string; phone: string; isAdmin: boolean }
interface Session { user: ClientUser | null; updates: Updates | null; authReady: boolean; loaded: boolean; refresh: () => Promise<void> }
const Ctx = createContext<Session>({ user: null, updates: null, authReady: false, loaded: false, refresh: async () => {} });
const onOrders = (path: string) => /^\/(orders|account)(\/|$)/.test(path);
export const useSession = () => use(Ctx);

/** Loads who is signed in after the page is up, so public pages stay cacheable, and keeps the cart saved to the account. */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Omit<Session, "refresh">>({ user: null, updates: null, authReady: false, loaded: false });
  const path = usePathname(), router = useRouter();
  const seen = useRef<string | null | undefined>(undefined);
  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/session", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status)); // a failed check doesn't mean logged out
      const j = await r.json();
      const updates = (j.updates ?? null) as Updates | null;
      setState((s) => ({
        // the same object while nothing changed, so the cart isn't synced again on every check
        user: s.user?.id === j.user?.id && s.user?.name === j.user?.name && s.user?.isAdmin === j.user?.isAdmin ? s.user : (j.user ?? null),
        updates, authReady: !!j.authReady, loaded: true,
      }));
      const news = updates?.latest ?? null;
      if (seen.current !== undefined && news && news.id !== seen.current) {
        const { pathname } = window.location;
        toast(news.title, { description: news.body, duration: 12_000, action: news.order && !pathname.endsWith(news.order) ? { label: "View", onClick: () => router.push(`/account/orders/${news.order}`) } : undefined });
        if (onOrders(pathname)) router.refresh();
      }
      if (j.user) seen.current = news?.id ?? null;
    } catch {
      setState((s) => ({ ...s, loaded: true }));
    }
  }, [router]);
  // signing in or out always ends in a navigation
  useEffect(() => { void refresh(); }, [path, refresh]);

  const userId = state.user?.id;
  // An order can become ready while its page is open. Ask often there, seldom elsewhere, and
  // never from a tab nobody is looking at. Coming back to the tab asks at once.
  useEffect(() => {
    if (!userId) return;
    const look = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = setInterval(look, onOrders(path) ? 30_000 : 180_000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [userId, path, refresh]);

  const synced = useRef<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout>, unsub = () => {}, live = true;
    const send = (method: "POST" | "PUT", lines: CartLine[]) =>
      fetch("/api/cart", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: lines.slice(0, 40) }) });
    void (async () => {
      const mark = `yt-cart-owner`;
      const known = localStorage.getItem(mark) === userId;
      // first time on this device: fold the visitor's cart in. After that the account's copy wins.
      const res = known ? await fetch("/api/cart", { cache: "no-store" }) : await send("POST", useCart.getState().lines);
      if (!live || !res.ok) return;
      localStorage.setItem(mark, userId);
      useCart.getState().load((await res.json()).items);
      synced.current = userId;
      let before = useCart.getState().lines;
      unsub = useCart.subscribe((s) => {
        if (s.lines === before) return;
        before = s.lines;
        clearTimeout(timer);
        timer = setTimeout(() => void send("PUT", s.lines), 500);
      });
    })().catch(() => {});
    return () => { live = false; unsub(); clearTimeout(timer); };
  }, [userId]);

  return <Ctx value={{ ...state, refresh }}>{children}</Ctx>;
}
