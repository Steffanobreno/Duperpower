// Amounts typed by a person: a comma before one or two digits is the decimal mark ("12,50" is
// 12.50, never 1,250), and a comma before three digits separates thousands.
// Usage: npx tsx tests/money.test.mjs
import assert from "node:assert/strict";
import * as format from "../src/lib/format.ts";

const { parseMoney, parsePercent } = format.default ?? format;
for (const [typed, cents] of [
  ["12,50", 1250], ["12.50", 1250], ["12,5", 1250], ["12,", 1200], ["$12,50", 1250], [" 12,50 ", 1250], ["45", 4500],
  ["1,200", 120000], ["1,200.00", 120000], ["1.200,50", 120050], ["0,50", 50], ["0", 0],
  ["", null], ["abc", null], ["-5", null],
]) assert.equal(parseMoney(typed), cents, `money ${JSON.stringify(typed)}`);
// A percent has no thousands, so any comma is the decimal mark, and every decimal counts (8.625% tax).
for (const [typed, percent] of [["12,5", 12.5], ["12,5%", 12.5], ["8.625%", 8.625], ["8,625", 8.625], ["10 %", 10], ["", null], ["abc", null], ["-5", null]]) {
  assert.equal(parsePercent(typed), percent, `percent ${JSON.stringify(typed)}`);
}
console.log("money: all good");
