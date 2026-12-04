// The Reports periods: weeks start on Monday, "15 days" ends today, the next ones start tomorrow,
// and every period compares with the one just before it, of the same length.
// Usage: npx tsx tests/report-period.test.mjs
import assert from "node:assert/strict";
import { PERIODS, isFuture, presetRange, previousRange } from "../src/lib/report-period.ts";

const today = "2026-12-04"; // a Friday
assert.deepEqual(presetRange("last_week", today), ["2026-11-23", "2026-11-29"]);
assert.deepEqual(presetRange("week_before", today), ["2026-11-16", "2026-11-22"]);
assert.deepEqual(presetRange("last15", today), ["2026-11-20", "2026-12-04"]);
assert.deepEqual(presetRange("next_week", today), ["2026-12-07", "2026-12-13"]);
assert.deepEqual(presetRange("next15", today), ["2026-12-05", "2026-12-19"]);
assert.deepEqual(presetRange("last_week", "2027-01-02"), ["2026-12-21", "2026-12-27"]);
assert.deepEqual(previousRange("2026-12-01", "2026-12-31"), ["2026-10-31", "2026-11-30"]);
assert.deepEqual(previousRange("2026-11-23", "2026-11-29"), ["2026-11-16", "2026-11-22"]);
assert.equal(isFuture("2026-12-05", today), true);
assert.equal(isFuture("2026-12-04", today), false);
assert.deepEqual(PERIODS.map((p) => p.key),
  ["today", "week", "last_week", "week_before", "last15", "next_week", "next15", "month", "last30", "year"]);
console.log("report-period: all good");
