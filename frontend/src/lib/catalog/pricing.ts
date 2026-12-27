import type { DesignConfig } from "@/lib/geometry/types";
import { accessoryOption, choiceOptions, textOption, variantOf } from "./design";
import type { ChargeRule, PaymentSettings, Product } from "./types";

export interface PriceLine { label: string; amount: number }
export interface UnitPrice { lines: PriceLine[]; unit: number }

export function textCharge(rule: ChargeRule | undefined, length: number): number {
  if (!rule || length === 0) return 0;
  if (rule.mode === "perCharacter") return Math.max(0, length - rule.included) * rule.amount;
  const tiers = [...rule.tiers].sort((a, b) => a.upTo - b.upTo);
  return (tiers.find((t) => length <= t.upTo) ?? tiers.at(-1))?.amount ?? 0;
}

/**
 * Price of one piece. The studio shows it live; checkout runs the same function on the
 * server against fresh database rows, and only that result is ever charged.
 */
export function priceOf(product: Product, design: DesignConfig, variantKey?: string | null): UnitPrice {
  const lines: PriceLine[] = [{ label: product.name, amount: product.basePrice }];
  const v = variantOf(product, variantKey);
  if (v?.priceDelta) lines.push({ label: v.name, amount: v.priceDelta });
  const t = textOption(product);
  const n = [...design.text.trim()].length;
  const charge = textCharge(t?.config.charge, n);
  if (charge) lines.push({ label: `${n} characters`, amount: charge });
  const a = accessoryOption(product)?.config.choices.find((c) => c.key === design.accessory);
  if (a?.amount) lines.push({ label: a.label, amount: a.amount });
  for (const o of choiceOptions(product)) {
    const c = o.config.choices.find((x) => x.key === design.choices?.[o.key]);
    if (c?.amount) lines.push({ label: c.label, amount: c.amount });
  }
  return { lines, unit: Math.max(0, lines.reduce((s, l) => s + l.amount, 0)) };
}

/** Deposit rounded up to a whole peso, never below the smallest payment the shop accepts, never above the total. */
export function depositFor(total: number, s: Pick<PaymentSettings, "depositPercent" | "minimumOnlineAmount">) {
  const raw = Math.ceil((total * s.depositPercent) / 100 / 100) * 100;
  const due = Math.min(total, Math.max(raw, s.minimumOnlineAmount));
  return { due, balance: total - due };
}
