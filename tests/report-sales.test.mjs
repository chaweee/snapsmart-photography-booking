import { test } from "node:test";
import assert from "node:assert/strict";
import { remainingBalances } from "../src/lib/reportSales.ts";

test("balances use verified payments per booking and exclude cancelled", () => {
  const bookings = [
    { id: "a", status: "Confirmed", total_amount: 100.5 },
    { id: "b", status: "Completed", total_amount: 50 },
    { id: "c", status: "Cancelled", total_amount: 500 },
  ];
  const payments = [
    { booking_id: "a", status: "Verified", amount: 30.25 },
    { booking_id: "a", status: "For Verification", amount: 20 },
    { booking_id: "b", status: "Verified", amount: 60 },
  ];
  assert.equal(remainingBalances(bookings, payments), 70.25);
});
