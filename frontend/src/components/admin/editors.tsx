"use client";

import { ImagePlus, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Check, Field, Input, Select } from "@/components/ui/form";
import { Badge } from "@/components/ui/misc";
import type { AccessoryOption, ColorOption, FontOption, Option, TextOption } from "@/lib/catalog/types";
import { saveOption, saveVariants } from "@/lib/server/admin-actions";
import { ActionForm } from "./action-form";

const toC = (v: string) => Math.round((Number(v) || 0) * 100);
const small = "h-10 text-sm";
const slug = (v: string) => v.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const Remove = ({ onClick, label, disabled }: { onClick: () => void; label: string; disabled?: boolean }) => <button type="button" onClick={onClick} disabled={disabled} aria-label={label} className="grid size-10 shrink-0 place-items-center rounded-md text-muted hover:bg-bad-soft hover:text-bad disabled:opacity-30"><Trash2 className="size-4" /></button>;
const Peso = ({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) => (
  <span className="relative w-28 shrink-0"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">₱</span><Input aria-label={label} inputMode="decimal" className={`${small} pl-7`} defaultValue={value / 100} onChange={(e) => onChange(toC(e.target.value))} /></span>
);

function TextEditor({ c, set }: { c: TextOption["config"]; set: (c: TextOption["config"]) => void }) {
  const charge = c.charge ?? { mode: "tiers" as const, tiers: [{ upTo: c.max, amount: 0 }] };
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3"><Field id="max" label="Most characters"><Input className={small} type="number" min={1} max={30} value={c.max} onChange={(e) => set({ ...c, max: Number(e.target.value) })} /></Field><Field id="def" label="Example shown first"><Input className={small} value={c.default} maxLength={30} onChange={(e) => set({ ...c, default: e.target.value })} /></Field></div>
      <Field id="help" label="Help text"><Input className={small} value={c.help ?? ""} maxLength={200} onChange={(e) => set({ ...c, help: e.target.value })} /></Field>
      <Field id="mode" label="Extra charge for longer names">
        <Select className={small} value={charge.mode} onChange={(e) => set({ ...c, charge: e.target.value === "tiers" ? { mode: "tiers", tiers: [{ upTo: c.max, amount: 0 }] } : { mode: "perCharacter", included: 3, amount: 0 } })}><option value="tiers">By length bracket</option><option value="perCharacter">Per extra character</option></Select>
      </Field>
      {charge.mode === "tiers" ? (
        <div className="grid gap-2">
          {charge.tiers.map((t, i) => (
            <div key={i} className="flex items-center gap-2 text-sm"><span className="shrink-0 text-muted">Up to</span><Input aria-label="Characters" className={`${small} w-20`} type="number" min={1} max={30} value={t.upTo} onChange={(e) => set({ ...c, charge: { ...charge, tiers: charge.tiers.map((x, n) => (n === i ? { ...x, upTo: Number(e.target.value) } : x)) } })} /><span className="shrink-0 text-muted">add</span><Peso label="Extra charge" value={t.amount} onChange={(amount) => set({ ...c, charge: { ...charge, tiers: charge.tiers.map((x, n) => (n === i ? { ...x, amount } : x)) } })} /><Remove label="Remove bracket" disabled={charge.tiers.length < 2} onClick={() => set({ ...c, charge: { ...charge, tiers: charge.tiers.filter((_, n) => n !== i) } })} /></div>
          ))}
          <Button size="sm" variant="quiet" className="justify-self-start" onClick={() => set({ ...c, charge: { ...charge, tiers: [...charge.tiers, { upTo: c.max, amount: 0 }] } })}><Plus className="size-4" />Add bracket</Button>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm"><Input aria-label="Included characters" className={`${small} w-20`} type="number" min={0} max={30} value={charge.included} onChange={(e) => set({ ...c, charge: { ...charge, included: Number(e.target.value) } })} /><span className="text-muted">included, then</span><Peso label="Charge per extra character" value={charge.amount} onChange={(amount) => set({ ...c, charge: { ...charge, amount } })} /><span className="text-muted">each</span></div>
      )}
    </div>
  );
}

function AccessoryEditor({ c, set }: { c: AccessoryOption["config"]; set: (c: AccessoryOption["config"]) => void }) {
  return (
    <div className="grid gap-2">
      {c.choices.map((x, i) => {
        const patch = (p: Partial<typeof x>) => set({ ...c, choices: c.choices.map((y, n) => (n === i ? { ...y, ...p } : y)) });
        return (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
            <Input aria-label="Choice name" className={`${small} min-w-36 flex-1`} value={x.label} onChange={(e) => patch({ label: e.target.value })} /><Peso label="Extra charge" value={x.amount} onChange={(amount) => patch({ amount })} />
            <label className="flex items-center gap-1.5"><input type="radio" className="size-4 accent-[var(--color-blue)]" checked={c.default === x.key} onChange={() => set({ ...c, default: x.key })} />Default</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" className="size-4 accent-[var(--color-blue)]" checked={!x.unavailable} onChange={(e) => patch({ unavailable: e.target.checked ? undefined : true })} />In stock</label>
            <Remove label={`Remove ${x.label}`} disabled={c.choices.length < 2 || c.default === x.key} onClick={() => set({ ...c, choices: c.choices.filter((_, n) => n !== i) })} />
          </div>
        );
      })}
      <Button size="sm" variant="quiet" className="justify-self-start" onClick={() => set({ ...c, choices: [...c.choices, { key: `choice-${Date.now().toString(36)}`, label: "", amount: 0 }] })}><Plus className="size-4" />Add choice</Button>
      <p className="text-xs text-muted">The preview draws a split ring for every choice except the one whose key is &ldquo;none&rdquo;.</p>
    </div>
  );
}

export function OptionEditor({ option, colors, fonts }: { option: Option & { id: string; is_active: boolean }; colors: { slug: string; name: string }[]; fonts: { key: string; label: string }[] }) {
  const [config, setConfig] = useState<Option["config"]>(option.config);
  const kinds = { text: "Text", font: "Font", color: "Color", accessory: "Accessory" };
  return (
    <details className="group py-4">
      <summary className="flex list-none items-center justify-between gap-3 text-[0.95rem] font-semibold text-navy [&::-webkit-details-marker]:hidden"><span>{option.label} <span className="font-normal text-muted">{kinds[option.kind]}</span></span><span className="flex items-center gap-2">{!option.is_active && <Badge>Off</Badge>}<span className="text-sm text-blue group-open:hidden">Edit</span></span></summary>
      <ActionForm action={saveOption} submit="Save option" variant="outline" size="sm" className="mt-4 grid gap-4">
        <input type="hidden" name="id" value={option.id} /><input type="hidden" name="config" value={JSON.stringify(config)} />
        <Field id={`label-${option.id}`} label="Label"><Input id={`label-${option.id}`} name="label" className={small} defaultValue={option.label} required maxLength={60} /></Field>
        {option.kind === "text" && <TextEditor c={config as TextOption["config"]} set={setConfig} />}
        {option.kind === "color" && <Field id={`d-${option.id}`} label="Starting color"><Select id={`d-${option.id}`} className={small} value={(config as ColorOption["config"]).default} onChange={(e) => setConfig({ ...(config as ColorOption["config"]), default: e.target.value })}>{colors.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</Select></Field>}
        {option.kind === "font" && <fieldset className="grid gap-2 text-sm"><legend className="mb-1 font-semibold text-navy">Fonts offered</legend>{fonts.map((f) => { const c = config as FontOption["config"]; return <label key={f.key} className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--color-blue)]" checked={c.choices.includes(f.key)} onChange={(e) => setConfig({ ...c, choices: e.target.checked ? [...c.choices, f.key] : c.choices.filter((k) => k !== f.key) })} />{f.label}</label>; })}</fieldset>}
        {option.kind === "accessory" && <><AccessoryEditor c={config as AccessoryOption["config"]} set={setConfig} /><Check name="active" label="Offer this option" defaultChecked={option.is_active} /></>}
      </ActionForm>
    </details>
  );
}

export function VariantEditor({ id, initial, scalable }: { id: string; initial: { key: string; name: string; priceDelta: number; scale: number | null }[]; scalable: boolean }) {
  const [list, setList] = useState(initial);
  const patch = (i: number, p: Partial<(typeof list)[number]>) => setList(list.map((v, n) => (n === i ? { ...v, ...p } : v)));
  return (
    <ActionForm action={saveVariants} submit="Save sizes" variant="outline" size="sm" className="grid gap-3">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="variants" value={JSON.stringify(list)} />
      {list.map((v, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
          <Input aria-label="Size name" className={`${small} min-w-32 flex-1`} value={v.name} onChange={(e) => patch(i, { name: e.target.value, key: initial[i]?.key ?? slug(e.target.value) })} />
          {scalable && <><span className="text-muted">scale</span><Input aria-label="Scale" className={`${small} w-20`} type="number" step={0.1} min={1} max={2.5} value={v.scale ?? 1.8} onChange={(e) => patch(i, { scale: Number(e.target.value) })} /></>}
          <span className="text-muted">add</span><Peso label="Price difference" value={v.priceDelta} onChange={(priceDelta) => patch(i, { priceDelta })} /><Remove label={`Remove ${v.name}`} disabled={list.length < 2} onClick={() => setList(list.filter((_, n) => n !== i))} />
        </div>
      ))}
      <Button size="sm" variant="quiet" className="justify-self-start" onClick={() => setList([...list, { key: "", name: "", priceDelta: 0, scale: scalable ? 1.4 : null }])}><Plus className="size-4" />Add size</Button>
      {scalable && <p className="text-xs text-muted">1.8 gives letters about 20 mm tall. Longer names fit at smaller scales.</p>}
    </ActionForm>
  );
}

export function ImagesField({ initial, canUpload }: { initial: { url: string; alt: string }[]; canUpload: boolean }) {
  const [images, setImages] = useState(initial), [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function upload(file: File) {
    setBusy(true);
    const body = new FormData();
    body.set("file", file);
    const r = await fetch("/api/admin/upload", { method: "POST", body }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok) { setImages((l) => [...l, { url: j.url, alt: "" }]); toast.success("Image uploaded. Save the product to keep it."); } else toast.error(j?.error ?? "The upload didn't go through.");
    setBusy(false);
    if (input.current) input.current.value = "";
  }
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-navy">Photos</p><input type="hidden" name="images" value={JSON.stringify(images)} />
      <ul className="grid gap-2">{images.map((m, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <li key={m.url} className="flex items-center gap-3"><img src={m.url} alt="" className="size-14 rounded-md object-cover" /><Input aria-label="Describe this photo" placeholder="Describe this photo" className={small} value={m.alt} onChange={(e) => setImages(images.map((x, n) => (n === i ? { ...x, alt: e.target.value } : x)))} /><Remove label="Remove photo" onClick={() => setImages(images.filter((_, n) => n !== i))} /></li>
      ))}</ul>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/avif" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <Button size="sm" variant="outline" className="mt-2" loading={busy} disabled={!canUpload} onClick={() => input.current?.click()}><ImagePlus className="size-4" />Upload photo</Button>
      <p className="mt-2 text-sm text-muted">{canUpload ? "The first photo replaces the 3D render on product cards. PNG, JPG, WebP or AVIF, up to 5 MB." : "Connect Supabase Storage to upload photos. Until then the 3D render is shown."}</p>
    </div>
  );
}
