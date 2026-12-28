export type OrderStatus = "pending_payment" | "down_payment_received" | "confirmed" | "in_production" | "ready_for_pickup" | "completed" | "cancelled";
export type PaymentStatus = "pending" | "paid" | "failed" | "expired" | "refunded";
type Tone = "neutral" | "blue" | "ok" | "warn" | "bad";

export const ORDER_STATUS: Record<OrderStatus, { label: string; tone: Tone; note: string }> = {
  pending_payment: { label: "Pending Payment", tone: "warn", note: "Pay the down payment to start production." },
  down_payment_received: { label: "Down Payment Received", tone: "blue", note: "We're checking your design before it goes to print." },
  confirmed: { label: "Confirmed", tone: "blue", note: "Your design is approved and in the print queue." },
  in_production: { label: "In Production", tone: "blue", note: "Your pieces are being printed and assembled." },
  ready_for_pickup: { label: "Ready for Pickup", tone: "ok", note: "Come and get it. Bring your order number." },
  completed: { label: "Completed", tone: "ok", note: "Picked up and paid in full." },
  cancelled: { label: "Cancelled", tone: "bad", note: "This order was cancelled." },
};
export const STEPS: OrderStatus[] = ["pending_payment", "down_payment_received", "confirmed", "in_production", "ready_for_pickup", "completed"];
export const ACTIVE: OrderStatus[] = ["pending_payment", "down_payment_received", "confirmed", "in_production", "ready_for_pickup"];

/** What an administrator may do next. The database enforces the money rules on top. */
export const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ["cancelled"],
  down_payment_received: ["confirmed", "cancelled"],
  confirmed: ["in_production", "cancelled"],
  in_production: ["ready_for_pickup", "confirmed"],
  ready_for_pickup: ["completed", "in_production"],
  completed: [],
  cancelled: [],
};

/** A customer may call off an order until money has arrived or a receipt is waiting. The server checks this again. */
export const canCancel = (o: { status: OrderStatus; amount_paid: number; checking: boolean }) => o.status === "pending_payment" && o.amount_paid === 0 && !o.checking;

export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: Tone }> = {
  pending: { label: "Pending", tone: "warn" }, paid: { label: "Paid", tone: "ok" }, failed: { label: "Failed", tone: "bad" },
  expired: { label: "Expired", tone: "neutral" }, refunded: { label: "Refunded", tone: "neutral" },
};
/** A payment sent by hand is a receipt someone at the shop has to look at. */
export const paymentLabel = (p: { status: PaymentStatus; provider?: string }): { label: string; tone: Tone } =>
  p.provider === "manual" && p.status === "pending" ? { label: "Being checked", tone: "blue" } : p.provider === "manual" && p.status === "failed" ? { label: "Not confirmed", tone: "bad" } : PAYMENT_STATUS[p.status];
export const METHOD: Record<string, string> = { gcash: "GCash", maya: "Maya", cash: "In person" };
export const KIND: Record<string, string> = { deposit: "Down payment", balance: "Remaining balance", full: "Full payment" };

export const paidLabel = (o: { amount_paid: number; total: number; deposit_due: number }): { label: string; tone: Tone } =>
  o.amount_paid >= o.total ? { label: "Fully paid", tone: "ok" } : o.amount_paid >= o.deposit_due ? { label: "Down payment paid", tone: "blue" } : { label: "Unpaid", tone: "warn" };
