// The Reports periods: weeks start on Monday, "15 days" ends today, the next ones start tomorrow,
// and every period compares with the one just before it, of the same length.
// Usage: npx tsx tests/report-period.test.mjs
import assert from "node:assert/strict";
import { PERIODS, isFuture, periodDays, presetRange, previousRange, reportPeriod } from "../src/lib/report-period.ts";

const today = "2026-12-04"; // a Friday
assert.deepEqual(presetRange("last_week", today), ["2026-11-23", "2026-11-29"]);
assert.deepEqual(presetRange("week_before", today), ["2026-11-16", "2026-11-22"]);
assert.deepEqual(presetRange("last15", today), ["2026-11-20", "2026-12-04"]);
assert.deepEqual(presetRange("next_week", today), ["2026-12-07", "2026-12-13"]);
assert.deepEqual(presetRange("next15", today), ["2026-12-05", "2026-12-19"]);
assert.deepEqual(presetRange("last_week", "2027-01-02"), ["2026-12-21", "2026-12-27"]);
assert.deepEqual(presetRange("last_month", today), ["2026-11-01", "2026-11-30"]);
assert.deepEqual(presetRange("last_month", "2027-01-15"), ["2026-12-01", "2026-12-31"]);
assert.deepEqual(presetRange("last_month", "2028-03-31"), ["2028-02-01", "2028-02-29"]);
// Whole months and years compare with the calendar months / year before.
assert.deepEqual(previousRange("2026-12-01", "2026-12-31"), ["2026-11-01", "2026-11-30"]);
assert.deepEqual(previousRange("2026-03-01", "2026-03-31"), ["2026-02-01", "2026-02-28"]);
assert.deepEqual(previousRange("2026-10-01", "2026-12-31"), ["2026-07-01", "2026-09-30"]);
assert.deepEqual(previousRange("2025-01-01", "2025-12-31"), ["2024-01-01", "2024-12-31"]);
assert.deepEqual(previousRange("2026-01-01", "2026-01-31"), ["2025-12-01", "2025-12-31"]);
assert.deepEqual(previousRange("2026-11-23", "2026-11-29"), ["2026-11-16", "2026-11-22"]);
assert.equal(isFuture("2026-12-05", today), true);
assert.equal(isFuture("2026-12-04", today), false);
assert.deepEqual(PERIODS.map((p) => p.key),
  ["today", "week", "last_week", "week_before", "last15", "next_week", "next15", "month", "last_month", "last30", "year"]);
// A typed range is capped at about 5 years; an impossible date isn't a custom range.
const huge = reportPeriod({ from: "0001-01-01", to: "2026-12-31" }, "2026-12-05");
assert.equal(huge.to, "2026-12-31");
assert.equal(periodDays(huge.from, huge.to), 1827);
assert.equal(reportPeriod({ from: "2026-02-31", to: "2026-03-05" }, "2026-12-05").period, "month");
console.log("report-period: all good");
