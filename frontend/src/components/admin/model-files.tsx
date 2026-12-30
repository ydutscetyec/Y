"use client";

import { Download, RefreshCw } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button, buttonStyles } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { formatDateTime } from "@/lib/money";
import type { ModelManifest } from "@/lib/server/generator";

const GlbViewer = dynamic(() => import("./glb-viewer"), { ssr: false });

/** Print files for one ordered design, made by the Python service from the saved snapshot. */
export function ModelFiles({ item, models, generatedAt, generator, storage, twoColor = null }: { twoColor?: "keys" | "holder" | null; item: string; models: ModelManifest | null; generatedAt: string | null; generator: boolean; storage: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"zip" | "store" | null>(null);
  if (!generator) return <p className="mt-3 text-sm text-warn">The model generator isn&apos;t connected, so STL files can&apos;t be made yet.</p>;

  async function zip() {
    setBusy("zip");
    const r = await fetch(`/api/admin/models/${item}`).catch(() => null);
    if (r?.ok) {
      const name = r.headers.get("content-disposition")?.match(/filename="(.+?)"/)?.[1] ?? "models.zip";
      const href = URL.createObjectURL(await r.blob());
      Object.assign(document.createElement("a"), { href, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
    } else toast.error((await r?.json().catch(() => null))?.error ?? "The files weren't generated. Try again.");
    setBusy(null);
  }
  async function store() {
    setBusy("store");
    const r = await fetch(`/api/admin/models/${item}`, { method: "POST" }).catch(() => null);
    if (r?.ok) { toast.success("Print files saved to storage"); router.refresh(); }
    else toast.error((await r?.json().catch(() => null))?.error ?? "The files weren't generated. Try again.");
    setBusy(null);
  }
  const grams = models?.parts.reduce((s, p) => s + p.solid_grams, 0) ?? 0;
  return (
    <div className="mt-4 rounded-md bg-soft p-3.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={zip} loading={busy === "zip"} disabled={!!busy}><Download className="size-4" aria-hidden />Download print files</Button>
        {storage && <Button size="sm" variant="quiet" onClick={store} loading={busy === "store"} disabled={!!busy}><RefreshCw className="size-4" aria-hidden />{models ? "Generate again" : "Save to storage"}</Button>}
        {models && (
          <Sheet title="Production model" side="center" className="max-w-3xl" trigger={<Button size="sm" variant="quiet">Inspect 3D model</Button>}>
            <GlbViewer src={`/api/admin/models/${item}/preview`} />
          </Sheet>
        )}
      </div>
      {twoColor === "holder" && <p className="mt-2.5 text-xs text-muted">Open <b className="text-ink">_body_with_name.3mf</b> in your slicer: the name is already in the body. Filament 1 is the body, filament 2 is the name. Print it lying on its back as it opens, with no supports. Print the other parts from their STL files. The heart is two halves to glue together with two 5.5 mm bits of 1.75 mm filament, then glue its peg into the cap.</p>}
      {twoColor === "keys" && <p className="mt-2.5 text-xs text-muted">Open <b className="text-ink">_buttons_with_letters.3mf</b> in your slicer: each letter is already in its button. Filament 1 is the button, filament 2 is the letter. Keep them face up, with no supports. Print the body from its STL.</p>}
      {models && (
        <>
          <ul className="mt-3 grid gap-1.5">{models.keys && <li><a href={`/api/admin/models/${item}/keys`} className={buttonStyles({ variant: "quiet", size: "sm", className: "-ml-2 h-7 px-2" })}>{models.keys.file}</a></li>}{models.parts.map((p) => (
            <li key={p.role} className="flex flex-wrap items-center justify-between gap-x-4"><a href={`/api/admin/models/${item}/${p.role}`} className={buttonStyles({ variant: "quiet", size: "sm", className: "-ml-2 h-7 px-2" })}>{p.file}</a><span className="tabular text-muted">{p.size_mm.map((n) => n.toFixed(1)).join(" × ")} mm, {p.volume_cm3.toFixed(2)} cm³</span></li>
          ))}</ul>
          <p className="mt-2 text-xs text-muted">Generated {generatedAt && formatDateTime(generatedAt)}. Up to {grams.toFixed(1)} g of PETG if printed solid.</p>
          {models.warnings.map((w) => <p key={w} className="mt-1 text-xs text-warn">{w}</p>)}
        </>
      )}
    </div>
  );
}
