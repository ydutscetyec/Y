import type { DesignConfig, GeneratorKey } from "@/lib/geometry/types";

export interface FilamentColor {
  slug: string;
  name: string;
  hex: string;
  isAvailable: boolean;
  isCalibrated: boolean;
}

export type ChargeRule =
  | { mode: "tiers"; tiers: { upTo: number; amount: number }[] }
  | { mode: "perCharacter"; included: number; amount: number };

export interface TextOption {
  key: string; kind: "text"; label: string;
  config: { min: number; max: number; default: string; help?: string; uppercase?: boolean; charge?: ChargeRule };
}
export interface FontOption { key: string; kind: "font"; label: string; config: { choices: string[]; default: string } }
/** `choices` limits the part to some filament colors. Left out, every color is offered. */
export interface ColorOption { key: string; kind: "color"; label: string; config: { default: string; needsText?: boolean; choices?: string[] } }
/**
 * A pick-one list. The one keyed "accessory" is the keychain ring;
 * any other key is a list the shop made up, like a scent or a gift box.
 */
export interface AccessoryOption {
  key: string; kind: "accessory"; label: string;
  config: { default: string; choices: Choice[] };
}
/** Choices with the same `group` are one thing in several colors: "Swivel clip, Red" in "Swivel clip". */
export interface Choice { key: string; label: string; amount: number; group?: string; unavailable?: boolean; image?: string }
export type Option = TextOption | FontOption | ColorOption | AccessoryOption;

export interface Variant { key: string; name: string; priceDelta: number; scale?: number; unavailable?: boolean }
export interface Preset { text: string; colors: DesignConfig["colors"]; accessory: string }

export interface Product {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  category: string;
  generator: GeneratorKey;
  basePrice: number;
  priceConfirmed: boolean;
  isAvailable: boolean;
  productionDays: [number, number];
  maxQuantity: number;
  /** `variant` ties a photo to one version, shown when the customer picks it */
  images: { url: string; alt: string; variant?: string }[];
  presets: Preset[];
  variants: Variant[];
  options: Option[];
}

export interface Category { slug: string; name: string; description: string }
export interface PaymentSettings {
  depositPercent: number;
  gcashEnabled: boolean;
  mayaEnabled: boolean;
  allowFullPayment: boolean;
  minimumOnlineAmount: number;
  inPersonEnabled: boolean;
  inPersonInstructions: string;
}
export interface PickupSettings { locationName: string; address: string; instructions: string; hours: { days: string; time: string }[] }
export interface SiteSettings {
  announcement: string; announcementEnabled: boolean; supportEmail: string; supportPhone: string;
  facebookUrl: string; instagramUrl: string; tiktokUrl: string;
}

export interface Catalog {
  /** false when no database is connected and the bundled starter catalogue is shown */
  live: boolean;
  categories: Category[];
  products: Product[];
  colors: FilamentColor[];
  payment: PaymentSettings;
  pickup: PickupSettings;
  site: SiteSettings;
  /** Where customers send the money. Never sent to visitors. Null until migration 0009 has run. */
  wallets: Record<"gcash" | "maya", WalletDetails> | null;
}
export interface WalletDetails { name: string; number: string; qr: string }
