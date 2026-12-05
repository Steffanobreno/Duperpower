// Donut slices: biggest first; with more than 6, the small ones (< 4%) become "Other"; the total
// never changes; every slice gets a color.
// Usage: npx tsx tests/slices.test.mjs
import assert from "node:assert/strict";
import { CHART_COLORS, OTHER_KEY, toSlices } from "../src/lib/slices.ts";

const row = (key, value) => ({ key, label: key, value, count: 1 });
const eight = [row("a", 400), row("b", 200), row("c", 150), row("d", 100), row("e", 60), row("f", 50), row("g", 20), row("h", 20)];
const s = toSlices(eight, { otherLabel: "Other" });
assert.equal(s.length, 7);
assert.equal(s.at(-1).key, OTHER_KEY);
assert.equal(s.at(-1).value, 40);
assert.equal(s.at(-1).count, 2);
assert.equal(s.reduce((n, x) => n + x.value, 0), 1000);
assert.deepEqual(s.slice(0, 3).map((x) => x.key), ["a", "b", "c"]);
assert.ok(s.every((x) => typeof x.color === "string" && x.color));

const five = toSlices([row("x", 1), row("y", 2), row("z", 3), row("w", 4), row("v", 5)], { otherLabel: "Other" });
assert.equal(five.length, 5);
assert.ok(!five.some((x) => x.key === OTHER_KEY));
// A real "other" (the "Other" payment method) next to the folded slice: keys stay unique.
const mixed = toSlices([row("other", 50), row("a", 40), row("b", 30), row("c", 20), row("d", 10), row("e", 9), row("f", 1), row("g", 1)], { otherLabel: "Other" });
assert.equal(new Set(mixed.map((x) => x.key)).size, mixed.length);
assert.ok(mixed.some((x) => x.key === "other") && mixed.some((x) => x.key === OTHER_KEY));

assert.deepEqual(toSlices([row("a", 0)], { otherLabel: "Other" }), []);
const own = toSlices([{ ...row("area", 5), color: "#123456" }], { otherLabel: "Other" });
assert.equal(own[0].color, "#123456");
assert.equal(CHART_COLORS.length, 6);
console.log("slices: all good");
