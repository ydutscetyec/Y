import { createHmac } from "node:crypto";
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseEvent, parseSession, verifySignature } from "./paymongo";

const secret = "whsk_test", body = '{"data":{"id":"x"}}';
const sign = (b = body, s = secret, t = "1700000000") => createHmac("sha256", s).update(`${t}.${b}`).digest("hex");

it("accepts a correct signature in the matching mode only", () => {
  expect(verifySignature(body, `t=1700000000,te=${sign()},li=`, secret, false)).toBe(true);
  expect(verifySignature(body, `t=1700000000,te=,li=${sign()}`, secret, true)).toBe(true);
  // a test-mode signature must never confirm a live payment
  expect(verifySignature(body, `t=1700000000,te=${sign()},li=`, secret, true)).toBe(false);
});

it.each([
  ["missing header", null], ["empty", ""], ["no timestamp", `te=${sign()}`], ["wrong secret", `t=1700000000,te=${sign(body, "other")}`],
  ["other body", `t=1700000000,te=${sign("{}")}`], ["other timestamp", `t=1700000001,te=${sign()}`], ["not hex", "t=1700000000,te=zz"],
])("rejects %s", (_, header) => expect(verifySignature(body, header, secret, false)).toBe(false));

it("reads both webhook shapes", () => {
  const session = { id: "cs_1", attributes: { payments: [{ id: "pay_0", attributes: { status: "failed", amount: 1 } }, { id: "pay_1", attributes: { status: "paid", amount: 12000, currency: "PHP", source: { type: "gcash" } } }] } };
  const v2 = parseEvent({ event_type: "send.webhook", data: { type: "checkout_session.payment.paid", livemode: false, data: session } });
  const v1 = parseEvent({ data: { id: "evt_1", type: "event", attributes: { type: "checkout_session.payment.paid", livemode: false, data: session } } });
  expect(v2).toEqual(v1);
  expect(parseSession(v2.resource).paid).toEqual({ id: "pay_1", amount: 12000, currency: "PHP", source: "gcash" });
});
