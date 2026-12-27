import { Link } from "@/components/ui/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return <div className="wrap grid min-h-[60vh] content-center justify-items-start py-20"><h1 className="text-h1">This page isn&apos;t here</h1><p className="mt-3 max-w-[48ch] text-lead text-muted">The link may be old, or the product may have been retired.</p><div className="mt-8 flex flex-wrap gap-3"><Button asChild size="lg"><Link href="/shop">Explore products</Link></Button><Button asChild size="lg" variant="outline"><Link href="/">Go home</Link></Button></div></div>;
}
