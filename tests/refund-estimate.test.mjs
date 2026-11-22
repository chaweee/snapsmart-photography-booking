import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateRefund } from "../src/lib/refundEstimate.ts";

const start = Date.parse("2026-11-01T00:00:00Z");
const payment = [{ id: "a", amount: 3000, verified_at: "2026-11-01T00:00:00Z" }];
test("72 hours inclusive then 1000 fee", () => {
  assert.equal(estimateRefund(payment, 3000, start + 72 * 3600000).fee, 0);
  assert.deepEqual(estimateRefund(payment, 3000, start + 72 * 3600000 + 1), { verified: 3000, fee: 1000, refund: 2000, verifiedAt: payment[0].verified_at });
});
test("clock starts when partial payments reach required down payment", () => {
  const payments = [{ id: "b", amount: 2000, verified_at: "2026-11-02T00:00:00Z" }, { id: "a", amount: 1000, verified_at: "2026-11-01T00:00:00Z" }];
  assert.equal(estimateRefund(payments, 3000, start + 72 * 3600000 + 1).fee, 0);
  assert.equal(estimateRefund(payments, 3000, start + 96 * 3600000 + 1).fee, 1000);
});
test("fee cannot exceed verified payments and amounts preserve cents", () => {
  assert.equal(estimateRefund([{ id: "a", amount: "500.01", verified_at: payment[0].verified_at }], 500, start + 73 * 3600000).refund, 0);
  assert.equal(estimateRefund([{ id: "a", amount: "3000.01", verified_at: payment[0].verified_at }], 3000, start + 73 * 3600000).refund, 2000.01);
});
test("missing verification timing does not produce an estimate", () => {
  assert.equal(estimateRefund([{ id: "a", amount: 3000, verified_at: null }], 3000, start), null);
});
