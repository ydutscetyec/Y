import "server-only";
import type { Catalog } from "@/lib/catalog/types";
import { ready } from "./env";

export type Wallet = "gcash" | "maya";
/**
 * How each wallet is paid. "proof": the customer sends the money and uploads the receipt.
 * "online": PayMongo. Filling in an account number is what chooses proof, so the shop can
 * run without a payment processor and move to one later without a new version.
 */
export type Way = "proof" | "online" | null;

export function wayOf(method: Wallet, { payment, wallets }: Pick<Catalog, "payment" | "wallets">): Way {
  if (!(method === "gcash" ? payment.gcashEnabled : payment.mayaEnabled)) return null;
  if (wallets?.[method]?.number && ready.storage) return "proof";
  return ready.payments ? "online" : null;
}
export const waysOf = (c: Pick<Catalog, "payment" | "wallets">): Record<Wallet, Way> => ({ gcash: wayOf("gcash", c), maya: wayOf("maya", c) });
