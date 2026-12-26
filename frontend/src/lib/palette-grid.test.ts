import { describe, expect, it } from "vitest";
import { columnsFor } from "@/lib/palette-grid";
describe("colour grid", () => {
  it("leaves no orphan on the last row", () => {
    expect([12, 14, 15, 16, 17, 20].map(columnsFor)).toEqual([4, 5, 5, 4, 5, 5]);
    // never a worse last row than the other option would give
    const fullness = (n: number, c: number) => (n % c === 0 ? Infinity : n % c);
    for (let n = 8; n <= 40; n++) {
      const c = columnsFor(n);
      const other = c === 5 ? 4 : 5;
      expect(fullness(n, c), `${n} colours: ${c} columns leaves ${n % c}`).toBeGreaterThanOrEqual(fullness(n, other));
    }
  });
});
