import type { DesignConfig, GeneratorKey, Role } from "@/lib/geometry/types";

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
export interface ColorOption { key: Role; kind: "color"; label: string; config: { default: string; needsText?: boolean } }
export interface AccessoryOption {
  key: string; kind: "accessory"; label: string;
  config: { default: string; choices: { key: string; label: string; amount: number; unavailable?: boolean }[] };
}
export type Option = TextOption | FontOption | ColorOption | AccessoryOption;

export interface Variant { key: string; name: string; priceDelta: number; scale?: number }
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
  images: { url: string; alt: string }[];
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
}
