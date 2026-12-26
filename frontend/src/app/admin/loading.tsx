import { Skeleton } from "@/components/ui/misc";
export default function Loading() {
  return <div className="grid gap-5" role="status" aria-label="Loading"><Skeleton className="h-10 w-56" /><Skeleton className="h-24" /><Skeleton className="h-28" /><Skeleton className="h-28" /></div>;
}
