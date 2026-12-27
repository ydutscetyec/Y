"use client";

import { useLinkStatus } from "next/link";
import { useEffect } from "react";
import { create } from "zustand";

const useLoading = create<{ n: number }>(() => ({ n: 0 }));

/** Sits inside every link and says when its page is on the way. */
export function Pending() {
  const { pending } = useLinkStatus();
  useEffect(() => {
    if (!pending) return;
    useLoading.setState((s) => ({ n: s.n + 1 }));
    return () => useLoading.setState((s) => ({ n: s.n - 1 }));
  }, [pending]);
  return null;
}

/** A thin bar at the top, so a press is answered at once even when the page takes a moment. */
export function NavProgress() {
  const busy = useLoading((s) => s.n > 0);
  if (!busy) return null;
  return <div role="progressbar" aria-label="Loading page" className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px] overflow-hidden"><div className="h-full w-full origin-left animate-[loading_6s_cubic-bezier(0.1,0.7,0.2,1)_forwards] bg-[#f8cb1c] shadow-[0_0_8px_#f8cb1c]" /></div>;
}
