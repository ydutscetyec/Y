"use client";

import { thumbOf } from "@/lib/catalog/photos";
import { ArrowLeft, ArrowRight, ExternalLink, ImagePlus, LoaderCircle, Plus, Star, Trash2 } from "lucide-react";
import { Link } from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Check, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, Notice } from "@/components/ui/misc";
import type { ProductDoc, VariantDraft } from "@/lib/catalog/product-doc";
import type { AccessoryOption, Option } from "@/lib/catalog/types";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { uploadPhoto } from "@/lib/upload";
import { KIND_NAME, OptionFields, Peso, Remove, newKey, small, type ColorRow } from "./editors";
import { Panel } from "./ui";

type Kind = ProductDoc["generator"];
const KINDS: { key: Kind; title: string; text: string }[] = [
  { key: "preset", title: "Photo product", text: "Anything you print from your own file. You add the photos, versions and options." },
  { key: "name-keychain", title: "Name keychain", text: "Drawn in 3D from the customer's text. The website makes the STL." },
  { key: "clicker", title: "Single clicker", text: "One key with a letter, drawn in 3D. The website makes the STL." },
  { key: "name-clicker", title: "Name clicker", text: "One key for each letter, drawn in 3D. The website makes the STL." },
  { key: "roll-on-holder", title: "Roll-on holder", text: "A case for a 10 ml roll-on bottle with a name on it, drawn in 3D. The website makes the print files." },
];
type Options = ProductDoc["options"];

export function ProductForm({ initial, blanks, categories, colors, fonts, canUpload, rings }: {
  initial: ProductDoc; blanks?: Record<Kind, ProductDoc>; categories: { id: string; name: string }[]; colors: ColorRow[]; fonts: { key: string; label: string; keycaps: boolean }[]; canUpload: boolean;
  /** the ring list already used in the shop, offered as the start for a new one */
  rings: { label: string; config: AccessoryOption["config"] } | null;
}) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const usable = p.generator.endsWith("clicker") ? fonts.filter((f) => f.keycaps) : fonts;
  const isNew = !p.id, photo = p.generator === "preset", dirty = p !== saved;
  const patch = (x: Partial<ProductDoc>) => setP((o) => ({ ...o, ...x }));
  const lowest = Math.max(0, p.price + Math.min(0, ...p.variants.filter((v) => v.inStock).map((v) => v.priceDelta)));

  // an answer about the product as it was says nothing about the product as it is now
  const [about, setAbout] = useState(p);
  if (about !== p) { setAbout(p); setError(null); }
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  function changeKind(kind: Kind) {
    if (kind === p.generator || !blanks) return;
    // keep what is about the product, take what belongs to the kind
    const b = blanks[kind];
    setP({ ...b, name: p.name, category: p.category, newCategory: p.newCategory, price: p.price, images: p.images.map((i) => ({ url: i.url, alt: i.alt })), short: p.short && p.short !== blanks[p.generator].short ? p.short : b.short, description: p.description && p.description !== blanks[p.generator].description ? p.description : b.description });
  }

  async function save(status: ProductDoc["status"]) {
    setBusy(status);
    setError(null);
    const r = await fetch("/api/admin/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...p, status, options: p.options.map((o) => ({ key: o.key.startsWith("new:") ? "" : o.key, kind: o.kind, label: o.label, config: o.config, active: o.active })) }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (!r?.ok || !j?.product) {
      const message = j?.error ?? (r ? "The product wasn't saved. Try again in a moment." : "We couldn't reach the website. Your changes are still here: check your connection and save again.");
      setError(message);
      toast.error(message, { duration: 7000 });
      setBusy(null);
      return;
    }
    const done = j.product as ProductDoc;
    setP(done);
    setSaved(done);
    setBusy(null);
    toast.success(status === "active" ? (saved.status === "active" ? "Saved. Customers see the changes now." : `${done.name} is now in the shop.`) : status === "archived" ? `${done.name} is archived.` : "Draft saved. Customers can't see it yet.");
    if (isNew) router.replace(`/admin/products/${done.id}`);
    else router.refresh();
  }

  return (
    <form className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]" onSubmit={(e) => { e.preventDefault(); void save(isNew ? "draft" : p.status); }}>
      <div className="grid gap-6">
        {isNew && blanks && (
          <Panel title="What are you adding?">
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Kind of product">
              {KINDS.map((k) => (
                <button key={k.key} type="button" role="radio" aria-checked={k.key === p.generator} onClick={() => changeKind(k.key)} className={cn("rounded-md border p-4 text-left transition-colors duration-150", k.key === p.generator ? "border-blue bg-sky" : "border-line hover:border-faint")}>
                  <span className="block font-semibold text-navy">{k.title}</span><span className="mt-1 block text-sm leading-snug text-muted">{k.text}</span>
                </button>
              ))}
            </div>
          </Panel>
        )}

        <Panel title="Details">
          {!p.priceConfirmed && <Notice tone="warn" className="mb-5">This price is a starting value. Saving confirms it.</Notice>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="name" label="Name" className="sm:col-span-2"><Input id="name" value={p.name} onChange={(e) => patch({ name: e.target.value })} required maxLength={120} placeholder="Panda Clicker" autoComplete="off" /></Field>
            <Field id="price" label="Price" hint={p.variants.length > 1 ? "Before any version or option adds to it." : undefined}><Peso id="price" value={p.price} onChange={(price) => patch({ price })} large className="w-full" /></Field>
            <Field id="category" label="Category">
              <Select id="category" value={p.category || "new"} onChange={(e) => patch(e.target.value === "new" ? { category: "" } : { category: e.target.value, newCategory: "" })}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}<option value="new">New category…</option></Select>
            </Field>
            {!p.category && <Field id="new-category" label="Name of the new category" className="sm:col-span-2"><Input id="new-category" value={p.newCategory} maxLength={80} onChange={(e) => patch({ newCategory: e.target.value })} /></Field>}
            <Field id="short" label="Short description" hint="One line, shown under the name in the shop." className="sm:col-span-2" optional><Input id="short" value={p.short} onChange={(e) => patch({ short: e.target.value })} maxLength={200} /></Field>
            <Field id="description" label="Description" className="sm:col-span-2" optional><Textarea id="description" value={p.description} onChange={(e) => patch({ description: e.target.value })} maxLength={3000} rows={5} /></Field>
          </div>
        </Panel>

        <Photos p={p} patch={patch} canUpload={canUpload} />
        <Versions p={p} setP={setP} />
        <OptionList p={p} patch={patch} colors={colors} fonts={usable} canUpload={canUpload} rings={rings} />
      </div>

      <div className="grid gap-6 xl:sticky xl:top-6">
        <Panel title={isNew ? "Ready?" : "Save"} action={!isNew ? <Badge tone={{ active: "ok", draft: "neutral", archived: "bad" }[saved.status] as "ok" | "neutral" | "bad"}>{{ active: "In the shop", draft: "Draft", archived: "Archived" }[saved.status]}</Badge> : undefined}>
          <div className="flex items-center gap-3">
            <div className="grid size-18 shrink-0 place-items-center overflow-hidden rounded-md bg-soft">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.images[0] || p.builtInPhoto ? <img src={thumbOf(p.images[0]?.url ?? p.builtInPhoto!)} alt="" className="size-full object-cover" /> : <ImagePlus className="size-5 text-faint" aria-hidden />}
            </div>
            <div className="min-w-0"><p className="truncate font-display font-bold text-navy">{p.name || "No name yet"}</p><p className="tabular text-sm text-muted">{p.options.length || p.variants.length > 1 ? "From " : ""}{peso(lowest)}</p></div>
          </div>
          {error && <Notice tone="bad" className="mt-4">{error}</Notice>}
          <div className="mt-5 grid gap-2.5">
            {isNew || p.status !== "active"
              ? <><Button onClick={() => save("active")} loading={busy === "active"} disabled={!!busy}>Publish to the shop</Button><Button type="submit" variant="outline" loading={busy === "draft"} disabled={!!busy} onClick={(e) => { if (!isNew) { e.preventDefault(); void save("draft"); } }}>{isNew ? "Save as draft" : p.status === "archived" ? "Move to drafts" : "Save draft"}</Button></>
              : <><Button type="submit" loading={busy === "active"} disabled={!!busy || !dirty}>{dirty ? "Save changes" : "All changes saved"}</Button><Button variant="outline" loading={busy === "draft"} disabled={!!busy} onClick={() => save("draft")}>Hide from the shop</Button></>}
            {!isNew && p.status !== "archived" && <Button variant="quiet" size="sm" loading={busy === "archived"} disabled={!!busy} onClick={() => window.confirm(`Archive ${p.name}? It leaves the shop and people's carts. Past orders keep it, and you can bring it back.`) && save("archived")}>Archive product</Button>}
          </div>
          {!isNew && saved.status === "active" && <Link href={`/product/${saved.slug}`} target="_blank" className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-blue hover:underline">See it in the shop<ExternalLink className="size-3.5" aria-hidden /></Link>}
        </Panel>
        <Panel title="Ordering">
          <div className="grid gap-4">
            <Check label="Taking orders" hint="Turn this off to pause the product without hiding it." checked={p.available} onChange={(e) => patch({ available: e.target.checked })} />
            <div className="grid grid-cols-2 gap-3">
              <Field id="min" label="Days, from"><Input id="min" type="number" min={0} max={90} value={p.days[0]} onChange={(e) => patch({ days: [Number(e.target.value), p.days[1]] })} /></Field>
              <Field id="max-days" label="to"><Input id="max-days" type="number" min={0} max={90} value={p.days[1]} onChange={(e) => patch({ days: [p.days[0], Number(e.target.value)] })} /></Field>
              <Field id="quantity" label="Most per order"><Input id="quantity" type="number" min={1} max={500} value={p.maxQuantity || ""} onChange={(e) => patch({ maxQuantity: Number(e.target.value) })} /></Field>
              <Field id="position" label="Place in shop"><Input id="position" type="number" min={0} max={999} value={p.position ?? ""} placeholder="Last" onChange={(e) => patch({ position: e.target.value === "" ? null : Number(e.target.value) })} /></Field>
            </div>
            {!isNew && <Field id="slug" label="Web address" hint={`/product/${p.slug}`}><Input id="slug" value={p.slug} maxLength={80} onChange={(e) => patch({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} /></Field>}
          </div>
        </Panel>
      </div>
    </form>
  );
}

function Photos({ p, patch, canUpload }: { p: ProductDoc; patch: (x: Partial<ProductDoc>) => void; canUpload: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0), [over, setOver] = useState(false);
  const list = useRef(p.images);
  useEffect(() => { list.current = p.images; }, [p.images]);
  const set = (images: ProductDoc["images"]) => { list.current = images; patch({ images }); };
  async function add(files: File[]) {
    const room = 12 - list.current.length;
    if (files.length > room) toast.error(`Twelve photos is the limit, so only the first ${Math.max(0, room)} will be added.`);
    const batch = files.slice(0, Math.max(0, room));
    setBusy((n) => n + batch.length);
    for (const f of batch) {
      await uploadPhoto(f).then((url) => set([...list.current, { url, alt: "" }]), (e: Error) => toast.error(e.message, { duration: 7000 }));
      setBusy((n) => n - 1);
    }
  }
  const move = (i: number, to: number) => { const l = [...p.images]; const [x] = l.splice(i, 1); l.splice(to, 0, x); set(l); };
  return (
    <Panel title="Photos" note={canUpload ? "The first one is what people see in the shop. Photos straight from your phone are fine." : "Connect Supabase Storage to upload photos."}>
      {!p.images.length && p.builtInPhoto && <Notice className="mb-4">The shop shows the 3D render for now. A photo you add takes its place.</Notice>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" onDragOver={(e) => { if (canUpload) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (canUpload) void add([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"))); }}>
        {p.images.map((m, i) => (
          <li key={m.url} className="grid content-start gap-2 rounded-md border border-line p-2">
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.url} alt={m.alt} className="aspect-square w-full rounded-[5px] bg-soft object-cover" />
              {i === 0 && <Badge className="absolute left-1.5 top-1.5 bg-white text-navy">Main photo</Badge>}
            </div>
            <div className="flex justify-between">
              <span className="flex">
                <button type="button" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move photo ${i + 1} earlier`} className="grid size-8 place-items-center rounded-md text-muted hover:bg-sky hover:text-navy disabled:opacity-30"><ArrowLeft className="size-4" /></button>
                <button type="button" disabled={i === p.images.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move photo ${i + 1} later`} className="grid size-8 place-items-center rounded-md text-muted hover:bg-sky hover:text-navy disabled:opacity-30"><ArrowRight className="size-4" /></button>
                {i > 0 && <button type="button" onClick={() => move(i, 0)} aria-label={`Make photo ${i + 1} the main photo`} title="Make main photo" className="grid size-8 place-items-center rounded-md text-muted hover:bg-sky hover:text-navy"><Star className="size-4" /></button>}
              </span>
              <button type="button" onClick={() => set(p.images.filter((_, n) => n !== i))} aria-label={`Remove photo ${i + 1}`} className="grid size-8 place-items-center rounded-md text-muted hover:bg-bad-soft hover:text-bad"><Trash2 className="size-4" /></button>
            </div>
            <Input aria-label={`Describe photo ${i + 1}`} placeholder="Describe it (optional)" className="h-9 px-2.5 text-sm" maxLength={200} value={m.alt} onChange={(e) => set(p.images.map((x, n) => (n === i ? { ...x, alt: e.target.value } : x)))} />
            {p.variants.length > 1 && <Select aria-label={`Version shown in photo ${i + 1}`} className="h-9 px-2 text-sm" value={m.variant ?? ""} onChange={(e) => set(p.images.map((x, n) => (n === i ? { url: x.url, alt: x.alt, ...(e.target.value ? { variant: e.target.value } : {}) } : x)))}><option value="">Any version</option>{p.variants.map((v) => <option key={v.key} value={v.key}>{v.name || "Unnamed version"}</option>)}</Select>}
          </li>
        ))}
        {p.images.length < 12 && (
          <li><button type="button" disabled={!canUpload} onClick={() => input.current?.click()} className={cn("grid aspect-square w-full place-content-center justify-items-center gap-2 rounded-md border border-dashed p-3 text-center text-sm font-semibold transition-colors duration-150 disabled:opacity-50", over ? "border-blue bg-sky text-blue" : "border-faint/60 text-navy hover:border-blue hover:bg-sky")}>
            {busy > 0 ? <><LoaderCircle className="size-6 animate-spin text-blue" aria-hidden />Uploading {busy}</> : <><ImagePlus className="size-6 text-blue" aria-hidden />Add photos</>}
          </button></li>
        )}
      </ul>
      <input ref={input} id="photo-files" type="file" multiple accept="image/*" className="sr-only" tabIndex={-1} aria-label="Photo files" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) void add(files); }} />
    </Panel>
  );
}

function Versions({ p, setP }: { p: ProductDoc; setP: React.Dispatch<React.SetStateAction<ProductDoc>> }) {
  const sizes = p.generator === "name-keychain", word = sizes ? "size" : "version", list = p.variants;
  const set = (variants: VariantDraft[]) => setP((o) => ({ ...o, variants, images: o.images.map((i) => (i.variant && !variants.some((v) => v.key === i.variant) ? { url: i.url, alt: i.alt } : i)) }));
  return (
    <Panel title={sizes ? "Sizes" : "Versions"} note={sizes ? "Customers get a size picker when there is more than one." : "Different designs of the same product, like with a face and without. Leave this empty if there's only one."}>
      {list.length > 0 && (
        <ul className="mb-3 grid gap-3">
          {list.map((v, i) => {
            const change = (x: Partial<VariantDraft>) => set(list.map((y) => (y.key === v.key ? { ...y, ...x } : y)));
            return (
              <li key={v.key} className="grid gap-2 rounded-md border border-line p-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Input aria-label={`Name of ${word} ${i + 1}`} placeholder={sizes ? "Large" : "With a face"} className={cn(small, "w-auto min-w-36 flex-1")} value={v.name} maxLength={60} onChange={(e) => change({ name: e.target.value })} />
                  {sizes && <><span className="text-muted">scale</span><Input aria-label={`Scale of ${word} ${i + 1}`} className={cn(small, "w-20")} type="number" step={0.1} min={1} max={2.5} value={v.scale ?? 1.8} onChange={(e) => change({ scale: Number(e.target.value) })} /></>}
                  <span className="text-muted">+</span><Peso label={`Price difference of ${word} ${i + 1}`} signed value={v.priceDelta} onChange={(priceDelta) => change({ priceDelta })} />
                  <Remove label={`Remove ${v.name || `${word} ${i + 1}`}`} disabled={sizes && list.length < 2} onClick={() => set(list.filter((x) => x.key !== v.key))} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-1.5"><input type="checkbox" className="size-4 accent-[var(--color-blue)]" checked={v.inStock} onChange={(e) => change({ inStock: e.target.checked })} />In stock</label><span className="tabular text-muted">Sells for {peso(Math.max(0, p.price + v.priceDelta))}</span></div>
              </li>
            );
          })}
        </ul>
      )}
      <Button size="sm" variant="outline" onClick={() => set([...list, { key: newKey("v"), name: "", priceDelta: 0, scale: sizes ? 1.4 : null, inStock: true }])}><Plus className="size-4" />Add {word}</Button>
      {!sizes && list.length === 1 && <p className="mt-3 text-sm text-muted">With only one version there&apos;s nothing to choose, so customers won&apos;t see a picker.</p>}
      {sizes && <p className="mt-3 text-xs text-muted">1.8 gives letters about 20 mm tall. Longer names fit at smaller scales.</p>}
    </Panel>
  );
}

function OptionList({ p, patch, colors, fonts, canUpload, rings }: { p: ProductDoc; patch: (x: Partial<ProductDoc>) => void; colors: ColorRow[]; fonts: { key: string; label: string }[]; canUpload: boolean; rings: { label: string; config: AccessoryOption["config"] } | null }) {
  const [open, setOpen] = useState<string | null>(null), [sharing, setSharing] = useState(false);
  const list = p.options, photo = p.generator === "preset";
  const set = (options: Options) => patch({ options });
  const add = (o: Option) => { set([...list, { ...o, active: true } as Options[number]]); setOpen(o.key); };
  const has = (key: string) => list.some((o) => o.key === key);
  const first = colors[0]?.slug ?? "white";
  const starts: { label: string; hide?: boolean; make: () => Option }[] = [
    { label: "Color", make: () => ({ key: newKey("new:c"), kind: "color", label: list.some((o) => o.kind === "color") ? "Second color" : "Color", config: { default: first } }) },
    { label: "Keychain ring", hide: has("accessory"), make: () => ({ key: "accessory", kind: "accessory", label: rings?.label ?? "Keychain ring", config: rings?.config ?? { default: "split-ring", choices: [{ key: "split-ring", label: "Split ring", amount: 0 }] } }) },
    { label: "Text box", hide: list.some((o) => o.kind === "text"), make: () => ({ key: newKey("new:t"), kind: "text", label: "Name", config: { min: 0, max: 12, default: "" } }) },
    { label: "Pick-one list", make: () => { const key = newKey(); return { key: newKey("new:l"), kind: "accessory", label: "", config: { default: key, choices: [{ key, label: "", amount: 0 }] } }; } },
  ];
  async function share(o: AccessoryOption) {
    if (!window.confirm("Use this ring list on every product that offers a ring? It replaces their lists, prices included.")) return;
    setSharing(true);
    const r = await fetch("/api/admin/rings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label: o.label, config: o.config }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setSharing(false);
    if (r?.ok) toast.success(`${j.products} ${j.products === 1 ? "product uses" : "products use"} this ring list now.`);
    else toast.error(j?.error ?? "The list wasn't copied. Try again.", { duration: 7000 });
  }
  return (
    <Panel title="Options" note="What the customer chooses, and what each choice adds to the price.">
      {list.length > 0 && (
        <ul className="mb-4 grid gap-3">
          {list.map((o, i) => {
            const change = (x: Partial<Options[number]>) => set(list.map((y) => (y.key === o.key ? ({ ...y, ...x } as Options[number]) : y)));
            const on = open === o.key;
            const about = o.kind === "accessory" ? `${o.config.choices.length} ${o.config.choices.length === 1 ? "choice" : "choices"}` : o.kind === "color" ? (o.config.choices?.length ? `${o.config.choices.length} colors` : "every color") : o.kind === "text" ? `up to ${o.config.max} characters` : `${o.config.choices.length} fonts`;
            return (
              <li key={o.key} className="rounded-md border border-line">
                <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : o.key)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                  <span className="min-w-0"><span className="font-semibold text-navy">{o.label || "New list"}</span> <span className="text-sm text-muted">{o.key === "accessory" ? "Rings" : KIND_NAME[o.kind]}, {about}</span></span>
                  <span className="flex shrink-0 items-center gap-2">{!o.active && <Badge>Off</Badge>}<span className="text-sm font-semibold text-blue">{on ? "Close" : "Edit"}</span></span>
                </button>
                {on && (
                  <div className="grid gap-4 border-t border-line p-4">
                    <Field id={`label-${i}`} label="What customers see" hint={o.kind === "accessory" && o.key !== "accessory" ? "For example: Scent, Gift box, Switch sound." : undefined}><Input id={`label-${i}`} className={small} value={o.label} maxLength={60} onChange={(e) => change({ label: e.target.value })} /></Field>
                    <OptionFields option={o} set={(config) => change({ config } as Partial<Options[number]>)} colors={colors} fonts={fonts} canUpload={canUpload} photo={photo} />
                    {o.fixed ? <p className="text-sm text-muted">This part belongs to the 3D model, so it can be renamed but not removed.</p> : (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                        <Check label="Offer this to customers" checked={o.active} onChange={(e) => change({ active: e.target.checked })} />
                        <span className="flex flex-wrap gap-2">
                          {o.key === "accessory" && <Button size="sm" variant="outline" loading={sharing} onClick={() => share(o as AccessoryOption)}>Use on every product</Button>}
                          <Button size="sm" variant="quiet" className="text-bad hover:bg-bad-soft" onClick={() => { set(list.filter((x) => x.key !== o.key)); setOpen(null); }}>Remove option</Button>
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2"><span className="text-sm text-muted">Add:</span>{starts.filter((s) => !s.hide).map((s) => <Button key={s.label} size="sm" variant="outline" onClick={() => add(s.make())}><Plus className="size-4" />{s.label}</Button>)}</div>
    </Panel>
  );
}
