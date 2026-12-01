import { test } from "node:test";
import assert from "node:assert/strict";
import { periodRange } from "../src/lib/reportPeriod.ts";

test("day uses an exclusive next-day boundary", () => {
  assert.deepEqual([periodRange("day", "2026-12-31").start, periodRange("day", "2026-12-31").end], ["2026-12-31", "2027-01-01"]);
});
test("week is Monday through Sunday across years", () => {
  const range = periodRange("week", "2027-01-01");
  assert.equal(range.start, "2026-12-28");
  assert.equal(range.end, "2027-01-04");
  assert.equal(range.label, "2026-12-28 to 2027-01-03");
});
test("month accounts for leap years and December", () => {
  assert.equal(periodRange("month", "2028-02-11").end, "2028-03-01");
  assert.equal(periodRange("month", "2026-12-01").end, "2027-01-01");
});
test("year covers exactly a calendar year", () => {
  const range = periodRange("year", "2026-08-15");
  assert.equal(range.start, "2026-01-01");
  assert.equal(range.end, "2027-01-01");
});
test("rejects invalid dates and supports all dates", () => {
  assert.equal(periodRange("day", "2026-02-30").key, "invalid");
  assert.equal(periodRange("month", "").key, "invalid");
  assert.equal(periodRange("all", "").key, "all");
});
