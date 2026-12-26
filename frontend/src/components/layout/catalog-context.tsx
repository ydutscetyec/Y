"use client";

import { createContext, use } from "react";
import type { Catalog } from "@/lib/catalog/types";

export type ClientCatalog = Pick<Catalog, "products" | "colors" | "payment" | "categories" | "live">;
const Ctx = createContext<ClientCatalog | null>(null);
export function CatalogProvider({ value, children }: { value: ClientCatalog; children: React.ReactNode }) {
  return <Ctx value={value}>{children}</Ctx>;
}
export function useCatalog(): ClientCatalog {
  const c = use(Ctx);
  if (!c) throw new Error("CatalogProvider is missing");
  return c;
}
