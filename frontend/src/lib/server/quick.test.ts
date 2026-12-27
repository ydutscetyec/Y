import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { thumbOf } from "../catalog/photos";
import { id, isOrderNumber, orderNumber } from "./quick";

it("only lets a plain id into a query", () => {
  expect(id("3f0c1d2e-aaaa-4bbb-8ccc-0123456789ab")).toBe("'3f0c1d2e-aaaa-4bbb-8ccc-0123456789ab'::uuid");
  for (const bad of ["", "1", "' or true --", "3f0c1d2e-aaaa-4bbb-8ccc-0123456789ab' or true --", "3f0c1d2e-aaaa-4bbb-8ccc-0123456789ab\n", "3f0c1d2eaaaa4bbb8ccc0123456789ab"]) expect(() => id(bad), bad).toThrow();
});

it("only lets a plain order number into a query", () => {
  expect(orderNumber("YT-261227-1002")).toBe("'YT-261227-1002'");
  for (const bad of ["", "YT", "yt-261227-1002", "YT-261227-1002'", "YT-261227-1002\n", "YT-1' or '1'='1", "YT_261227", "A".repeat(41)]) { expect(isOrderNumber(bad), bad).toBe(false); expect(() => orderNumber(bad), bad).toThrow(); }
});

it("asks for a small photo only where one was made", () => {
  const u = "https://x.supabase.co/storage/v1/object/public/products/3f0c1d2e-aaaa-4bbb-8ccc-0123456789ab";
  expect(thumbOf(`${u}-l.webp`)).toBe(`${u}-s.webp`);
  for (const same of [`${u}.webp`, "/renders/card-clicker.webp", "https://example.com/red-l.jpg"]) expect(thumbOf(same)).toBe(same);
});
