"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const Showcase = dynamic(() => import("./showcase").then((m) => m.Showcase), { ssr: false });

/** Holds the space and loads the engine only as the section comes near, so the hero is never slowed down. */
export function LazyShowcase() {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: "500px" });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, []);
  return <div ref={box} className="min-h-[58rem] sm:min-h-[62rem] lg:min-h-[31.5rem]">{near && <Showcase />}</div>;
}
