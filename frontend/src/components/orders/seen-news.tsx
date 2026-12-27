"use client";

import { useEffect, useRef } from "react";
import { useSession } from "@/components/layout/session";

/** Clears the badge once the news is really on screen. A preloaded page doesn't count as read. */
export function SeenNews() {
  const { updates, refresh } = useSession();
  const unread = updates?.unread ?? 0, busy = useRef(false);
  useEffect(() => {
    if (!unread || busy.current) return;
    const t = setTimeout(async () => {
      busy.current = true;
      const r = await fetch("/api/updates", { method: "POST" }).catch(() => null);
      busy.current = false;
      if (r?.ok) void refresh();
    }, 1500);
    return () => clearTimeout(t);
  }, [unread, refresh]);
  return null;
}
