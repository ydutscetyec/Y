"use client";

import { usePathname } from "next/navigation";
import { createContext, use, useCallback, useEffect, useRef, useState } from "react";
import { useCart, type CartLine } from "@/lib/cart/store";

export interface ClientUser { id: string; name: string; email: string; phone: string; isAdmin: boolean }
interface Session { user: ClientUser | null; authReady: boolean; loaded: boolean; refresh: () => Promise<void> }
const Ctx = createContext<Session>({ user: null, authReady: false, loaded: false, refresh: async () => {} });
export const useSession = () => use(Ctx);

/** Loads who is signed in after the page is up, so public pages stay cacheable, and keeps the cart saved to the account. */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Omit<Session, "refresh">>({ user: null, authReady: false, loaded: false });
  const path = usePathname();
  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/session", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status)); // a failed check doesn't mean logged out
      const j = await r.json();
      setState((s) => (s.loaded && s.user?.id === j.user?.id && s.user?.name === j.user?.name ? s : { user: j.user ?? null, authReady: !!j.authReady, loaded: true }));
    } catch {
      setState((s) => ({ ...s, loaded: true }));
    }
  }, []);
  // signing in or out always ends in a navigation
  useEffect(() => { void refresh(); }, [path, refresh]);

  const userId = state.user?.id;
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
