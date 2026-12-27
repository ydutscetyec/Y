"use client";

import { groupChoices, shortLabel } from "@/lib/catalog/design";
import { thumbOf } from "@/lib/catalog/photos";
import { ImagePlus, LoaderCircle, Plus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Swatch } from "@/components/studio/palette";
import { Button } from "@/components/ui/button";
import { Check, Field, Input, Select } from "@/components/ui/form";
import { Badge } from "@/components/ui/misc";
import type { AccessoryOption, Choice, ColorOption, FontOption, Option, TextOption } from "@/lib/catalog/types";
import { cn } from "@/lib/cn";
import { saveOption } from "@/lib/server/admin-actions";
import { uploadPhoto } from "@/lib/upload";
import { ActionForm } from "./action-form";

export interface ColorRow { slug: string; name: string; hex: string }
export const small = "h-10 text-sm";
export const newKey = (prefix = "c") => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
export const Remove = ({ onClick, label, disabled }: { onClick: () => void; label: string; disabled?: boolean }) => <button type="button" onClick={onClick} disabled={disabled} aria-label={label} className="grid size-10 shrink-0 place-items-center rounded-md text-muted hover:bg-bad-soft hover:text-bad disabled:opacity-30"><Trash2 className="size-4" /></button>;

const parsePesos = (v: string) => Math.round((Number(v.replace(/,/g, "")) || 0) * 100);
const showPesos = (v: number) => (v % 100 ? (v / 100).toFixed(2) : String(v / 100));
/** Pesos on screen, centavos in the data. Keeps "12." while it is being typed. */
export function Peso({ value, onChange, label, id, signed, large, className }: { value: number; onChange: (n: number) => void; label?: string; id?: string; signed?: boolean; large?: boolean; className?: string }) {
  const [text, setText] = useState(showPesos(value));
  const shown = parsePesos(text) === value ? text : showPesos(value);
  return (
    <span className={cn("relative w-28 shrink-0", className)}>
      <span className={cn("pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted", !large && "text-sm")}>₱</span>
      <Input id={id} aria-label={label} inputMode={signed ? "text" : "decimal"} autoComplete="off" className={cn(!large && small, large ? "pl-8" : "pl-7")} value={shown} onFocus={(e) => e.target.select()}
        onChange={(e) => { const v = e.target.value.replace(signed ? /[^\d.,-]/g : /[^\d.,]/g, ""); setText(v); onChange(parsePesos(v)); }} />
    </span>
  );
}

/** A thumbnail that is also the upload button. */
export function PhotoButton({ url, onChange, canUpload, label }: { url?: string; onChange: (url: string | undefined) => void; canUpload: boolean; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!canUpload && !url) return null;
  return (
    <span className="relative shrink-0">
      <button type="button" disabled={!canUpload || busy} onClick={() => input.current?.click()} aria-label={url ? `Change the photo of ${label}` : `Add a photo of ${label}`} title={url ? "Change photo" : "Add photo"}
        className={cn("grid size-10 place-items-center overflow-hidden rounded-md border text-muted hover:border-blue hover:text-blue", url ? "border-line" : "border-dashed border-faint/60")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : url ? <img src={thumbOf(url)} alt="" className="size-full object-cover" /> : <ImagePlus className="size-4" aria-hidden />}
      </button>
      {url && <button type="button" onClick={() => onChange(undefined)} aria-label={`Remove the photo of ${label}`} className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-navy text-white hover:bg-bad"><X className="size-3" /></button>}
      <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        setBusy(true);
        await uploadPhoto(file).then(onChange, (x: Error) => toast.error(x.message, { duration: 7000 }));
        setBusy(false);
      }} />
    </span>
  );
}

export function TextEditor({ c, set, photo }: { c: TextOption["config"]; set: (c: TextOption["config"]) => void; photo?: boolean }) {
  const charge = c.charge ?? { mode: "tiers" as const, tiers: [{ upTo: c.max, amount: 0 }] };
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3"><Field id="max" label="Most characters"><Input id="max" className={small} type="number" min={1} max={30} value={c.max || ""} onChange={(e) => set({ ...c, max: Number(e.target.value) })} /></Field><Field id="def" label="Example shown first" optional={photo}><Input id="def" className={small} value={c.default} maxLength={30} onChange={(e) => set({ ...c, default: e.target.value })} /></Field></div>
      <Field id="help" label="Help text" optional><Input id="help" className={small} value={c.help ?? ""} maxLength={200} onChange={(e) => set({ ...c, help: e.target.value })} /></Field>
      {photo && <Check label="Customers have to fill this in" checked={c.min > 0} onChange={(e) => set({ ...c, min: e.target.checked ? 1 : 0 })} />}
      <Field id="mode" label="Extra charge for longer text">
        <Select id="mode" className={small} value={charge.mode} onChange={(e) => set({ ...c, charge: e.target.value === "tiers" ? { mode: "tiers", tiers: [{ upTo: c.max, amount: 0 }] } : { mode: "perCharacter", included: 3, amount: 0 } })}><option value="tiers">By length bracket</option><option value="perCharacter">Per extra character</option></Select>
      </Field>
      {charge.mode === "tiers" ? (
        <div className="grid gap-2">
          {charge.tiers.map((t, i) => (
            <div key={i} className="flex items-center gap-2 text-sm"><span className="shrink-0 text-muted">Up to</span><Input aria-label="Characters" className={`${small} w-20`} type="number" min={1} max={30} value={t.upTo || ""} onChange={(e) => set({ ...c, charge: { ...charge, tiers: charge.tiers.map((x, n) => (n === i ? { ...x, upTo: Number(e.target.value) } : x)) } })} /><span className="shrink-0 text-muted">add</span><Peso label="Extra charge" value={t.amount} onChange={(amount) => set({ ...c, charge: { ...charge, tiers: charge.tiers.map((x, n) => (n === i ? { ...x, amount } : x)) } })} /><Remove label="Remove bracket" disabled={charge.tiers.length < 2} onClick={() => set({ ...c, charge: { ...charge, tiers: charge.tiers.filter((_, n) => n !== i) } })} /></div>
          ))}
          <Button size="sm" variant="quiet" className="justify-self-start" onClick={() => set({ ...c, charge: { ...charge, tiers: [...charge.tiers, { upTo: c.max, amount: 0 }] } })}><Plus className="size-4" />Add bracket</Button>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm"><Input aria-label="Included characters" className={`${small} w-20`} type="number" min={0} max={30} value={charge.included} onChange={(e) => set({ ...c, charge: { ...charge, included: Number(e.target.value) } })} /><span className="text-muted">included, then</span><Peso label="Charge per extra character" value={charge.amount} onChange={(amount) => set({ ...c, charge: { ...charge, amount } })} /><span className="text-muted">each</span></div>
      )}
    </div>
  );
}

/** A pick-one list: rings, scents, gift boxes. Each choice can have its own photo, price and stock. */
export function ChoicesEditor({ c, set, ring, canUpload, name }: { c: AccessoryOption["config"]; set: (c: AccessoryOption["config"]) => void; ring?: boolean; canUpload: boolean; name: string }) {
  const add = (x: Choice) => set({ default: c.choices.length ? c.default : x.key, choices: [...c.choices, x] });
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  // inside a kind only the color is typed; customers and orders still read "Swivel clip, Red"
  const rename = (x: Choice, v: string) => (x.group ? { label: v ? `${x.group}, ${v}` : "" } : { label: v });
  const row = (x: Choice) => {
          const i = c.choices.indexOf(x);
          const patch = (p: Partial<Choice>) => set({ ...c, choices: c.choices.map((y) => (y.key === x.key ? { ...y, ...p } : y)) });
          const title = x.label || `choice ${i + 1}`;
          return (
            <li key={x.key} className="grid gap-2 rounded-md border border-line p-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <PhotoButton url={x.image} canUpload={canUpload} label={title} onChange={(image) => patch({ image })} />
                <Input aria-label={`Choice ${i + 1} of ${name}`} placeholder={x.group ? "Color, for example Red" : "Name of this choice"} className={cn(small, "w-auto min-w-32 flex-1")} value={shortLabel(x)} maxLength={x.group ? 58 - x.group.length : 60} onChange={(e) => patch(rename(x, e.target.value))} />
                <span className="text-muted">+</span><Peso label={`Extra charge for ${title}`} value={x.amount} onChange={(amount) => patch({ amount })} />
                <Remove label={`Remove ${title}`} disabled={c.choices.length < 2} onClick={() => { const rest = c.choices.filter((y) => y.key !== x.key); set({ default: c.default === x.key ? (rest.find((y) => !y.unavailable) ?? rest[0]).key : c.default, choices: rest }); }} />
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1.5">
                <label className="flex items-center gap-1.5"><input type="checkbox" className="size-4 accent-[var(--color-blue)]" checked={!x.unavailable} onChange={(e) => patch({ unavailable: e.target.checked ? undefined : true })} />In stock</label>
                <label className="flex items-center gap-1.5"><input type="radio" className="size-4 accent-[var(--color-blue)]" checked={c.default === x.key} onChange={() => set({ ...c, default: x.key })} />Picked first</label>
              </div>
            </li>
          );
  };
  return (
    <div className="grid gap-3">
      <ul className="grid gap-3">
        {groupChoices(c.choices).map((g) => {
          const kind = g.list[0].group;
          if (!kind) return row(g.list[0]);
          const mixed = g.list.some((x) => x.amount !== g.list[0].amount), out = g.list.filter((x) => x.unavailable).length;
          return (
            <li key={`group ${kind}`} className="grid gap-2 rounded-md border border-line bg-soft p-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {g.list[0].image && <img src={thumbOf(g.list[0].image)} alt="" className="size-10 rounded-md bg-white object-contain p-0.5" />}
                <span className="min-w-32 flex-1"><b className="block font-semibold text-navy">{kind}</b><span className="text-muted">{g.list.length === 1 ? shortLabel(g.list[0]) || "1 color" : `${g.list.length} colors`}{out > 0 && `, ${out} out of stock`}{mixed && ", prices differ"}</span></span>
                <span className="text-muted">+</span><Peso label={`Extra charge for every ${kind}`} value={g.list[0].amount} onChange={(amount) => set({ ...c, choices: c.choices.map((y) => (y.group === kind ? { ...y, amount } : y)) })} />
              </div>
              <details open={!!opened[kind]} onToggle={(e) => { const open = e.currentTarget.open; setOpened((o) => ({ ...o, [kind]: open })); }}><summary className="cursor-pointer py-1 font-semibold text-blue">Colors, photos and stock</summary>
                <ul className="mt-2 grid gap-2 [&>li]:bg-white">{g.list.map(row)}</ul>
              </details>
              <Button size="sm" variant="outline" className="justify-self-start" aria-label={`Add a color of ${kind}`} onClick={() => { setOpened((o) => ({ ...o, [kind]: true })); add({ key: newKey(), label: "", amount: g.list[0].amount, group: kind }); }}><Plus className="size-4" />Add color</Button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => add({ key: newKey(), label: "", amount: 0 })}><Plus className="size-4" />Add choice</Button>
        {ring && !c.choices.some((x) => x.key === "none") && <Button size="sm" variant="quiet" onClick={() => add({ key: "none", label: "No ring", amount: 0 })}><Plus className="size-4" />Add &ldquo;No ring&rdquo;</Button>}
      </div>
    </div>
  );
}

export function ColorEditor({ c, set, colors, name }: { c: ColorOption["config"]; set: (c: ColorOption["config"]) => void; colors: ColorRow[]; name: string }) {
  const some = !!c.choices?.length, offered = some ? colors.filter((x) => c.choices!.includes(x.slug)) : colors;
  const pick = (choices: string[]) => set({ ...c, choices, default: choices.includes(c.default) ? c.default : choices[0] });
  return (
    <div className="grid gap-4">
      <fieldset className="grid gap-2 text-sm"><legend className="mb-1.5 font-semibold text-navy">Colors offered</legend>
        <label className="flex items-center gap-2"><input type="radio" className="size-4 accent-[var(--color-blue)]" checked={!some} onChange={() => set({ ...c, choices: undefined })} />Every filament color</label>
        <label className="flex items-center gap-2"><input type="radio" className="size-4 accent-[var(--color-blue)]" checked={some} onChange={() => pick([c.default])} />Only these</label>
        {some && (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {colors.map((x) => {
              const on = c.choices!.includes(x.slug);
              return <button key={x.slug} type="button" aria-pressed={on} disabled={on && c.choices!.length < 2} onClick={() => pick(on ? c.choices!.filter((s) => s !== x.slug) : [...c.choices!, x.slug])} className={cn("flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[0.8rem] transition-colors duration-150", on ? "border-blue bg-sky font-semibold text-navy" : "border-line text-muted hover:border-faint")}><Swatch hex={x.hex} className="size-4" />{x.name}</button>;
            })}
          </div>
        )}
      </fieldset>
      <Field id={`start-${name}`} label="Starting color"><Select id={`start-${name}`} className={small} value={c.default} onChange={(e) => set({ ...c, default: e.target.value })}>{offered.map((x) => <option key={x.slug} value={x.slug}>{x.name}</option>)}</Select></Field>
    </div>
  );
}

export function FontEditor({ c, set, fonts }: { c: FontOption["config"]; set: (c: FontOption["config"]) => void; fonts: { key: string; label: string }[] }) {
  return (
    <fieldset className="grid gap-2 text-sm"><legend className="mb-1 font-semibold text-navy">Fonts offered</legend>
      {fonts.map((f) => <label key={f.key} className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--color-blue)]" checked={c.choices.includes(f.key)} disabled={c.choices.length < 2 && c.choices.includes(f.key)} onChange={(e) => { const choices = e.target.checked ? [...c.choices, f.key] : c.choices.filter((k) => k !== f.key); set({ choices, default: choices.includes(c.default) ? c.default : choices[0] }); }} />{f.label}</label>)}
    </fieldset>
  );
}

export const KIND_NAME: Record<Option["kind"], string> = { text: "Text box", font: "Font", color: "Color", accessory: "Pick one" };
/** The right editor for an option, whichever page it is on. */
export function OptionFields({ option, set, colors, fonts, canUpload, photo }: { option: Option; set: (config: Option["config"]) => void; colors: ColorRow[]; fonts: { key: string; label: string }[]; canUpload: boolean; photo?: boolean }) {
  if (option.kind === "text") return <TextEditor c={option.config} set={set} photo={photo} />;
  if (option.kind === "font") return <FontEditor c={option.config} set={set} fonts={fonts} />;
  if (option.kind === "color") return <ColorEditor c={option.config} set={set} colors={colors} name={option.key || "new"} />;
  return <ChoicesEditor c={option.config} set={set} ring={option.key === "accessory"} canUpload={canUpload} name={option.label} />;
}

/** One option, saved on its own from the Options page. */
export function OptionEditor({ option, colors, fonts, canUpload }: { option: Option & { id: string; is_active: boolean }; colors: ColorRow[]; fonts: { key: string; label: string }[]; canUpload: boolean }) {
  const [config, setConfig] = useState<Option["config"]>(option.config);
  return (
    <details className="group py-4">
      <summary className="flex list-none items-center justify-between gap-3 text-[0.95rem] font-semibold text-navy [&::-webkit-details-marker]:hidden"><span>{option.label} <span className="font-normal text-muted">{KIND_NAME[option.kind]}</span></span><span className="flex items-center gap-2">{!option.is_active && <Badge>Off</Badge>}<span className="text-sm text-blue group-open:hidden">Edit</span></span></summary>
      <ActionForm action={saveOption} submit="Save option" variant="outline" size="sm" className="mt-4 grid gap-4">
        <input type="hidden" name="id" value={option.id} /><input type="hidden" name="config" value={JSON.stringify(config)} />
        <Field id={`label-${option.id}`} label="Label"><Input id={`label-${option.id}`} name="label" className={small} defaultValue={option.label} required maxLength={60} /></Field>
        <OptionFields option={{ ...option, config } as Option} set={setConfig} colors={colors} fonts={fonts} canUpload={canUpload} />
        {option.kind === "accessory" && <Check name="active" label="Offer this option" defaultChecked={option.is_active} />}
      </ActionForm>
    </details>
  );
}
