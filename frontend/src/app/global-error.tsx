"use client";
export default function GlobalError({ reset }: { reset: () => void }) {
  return <html lang="en"><body style={{ fontFamily: "system-ui", padding: "4rem 1.5rem", color: "#10265b" }}><h1>Something went wrong</h1><p>Reload the page. Your cart is saved on this device.</p><button onClick={reset}>Try again</button></body></html>;
}
