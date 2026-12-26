"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function DeleteDesign({ id, name }: { id: string; name: string }) {
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  const router = useRouter();
  if (!sure) return <Button size="sm" variant="quiet" onClick={() => setSure(true)} aria-label={`Delete ${name}`}>Delete</Button>;
  return (
    <Button size="sm" variant="danger" loading={busy} onBlur={() => setSure(false)} autoFocus onClick={async () => {
      setBusy(true);
      const r = await fetch(`/api/designs/${id}`, { method: "DELETE" }).catch(() => null);
      if (r?.ok) { toast.success("Design deleted"); router.refresh(); } else { toast.error("The design wasn't deleted. Try again."); setBusy(false); }
    }}>Delete for good</Button>
  );
}
