import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderSnapshot } from "./orders";

vi.mock("server-only", () => ({}));
vi.mock("./env", () => ({ env: { generatorUrl: "http://generator", generatorKey: "k" }, ready: { generator: true } }));
vi.mock("./auth", () => ({ HttpError: class extends Error { constructor(public status: number, message: string) { super(message); } } }));
import { generateModels } from "./generator";

const order = { generator: "roll-on-holder", design: { text: "Rol", font: "caveat", choices: { top: "heart", flower: "flower" } }, colors: [{ role: "body", hex: "#112233" }] } as unknown as OrderSnapshot;
const page = (status: number) => new Response("<html>Bad Gateway</html>", { status });
const run = () => generateModels(order, { mode: "zip" }).then((r) => r.status, (e) => e);

describe("asking the generator for print files", () => {
  const ask = vi.fn();
  beforeEach(() => { vi.useFakeTimers(); ask.mockReset(); vi.stubGlobal("fetch", ask); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("waits while Render wakes it up", async () => {
    ask.mockResolvedValueOnce(page(502)).mockResolvedValueOnce(page(503)).mockResolvedValueOnce(new Response("zip"));
    const done = run();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await done).toBe(200);
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("gives up after a while and says what to do", async () => {
    ask.mockImplementation(async () => page(502));
    const done = run();
    await vi.advanceTimersByTimeAsync(120_000);
    expect((await done).message).toContain("still waking up");
  });

  it("passes on the generator's own errors at once", async () => {
    ask.mockResolvedValue(Response.json({ error: { message: "Couldn't save the files. Try again." } }, { status: 502 }));
    expect((await run()).message).toBe("Couldn't save the files. Try again.");
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
