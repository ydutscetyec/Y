"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <div className="mx-auto grid min-h-[60vh] max-w-xl content-center justify-items-start px-5 py-20"><h1 className="text-h2">This page didn&apos;t load</h1><p className="mt-3 text-muted">Your cart and designs are safe. Try again, and if it keeps happening, contact us{error.digest ? ` and mention code ${error.digest}` : ""}.</p><Button className="mt-6" onClick={reset}>Try again</Button></div>;
}
