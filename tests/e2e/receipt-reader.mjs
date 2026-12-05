// Read receipt with AI. Start the app with ANTHROPIC_API_KEY=test ANTHROPIC_BASE_URL=http://localhost:4599
// (this test answers there as a fake Claude API). Attach a photo → "Read receipt" fills the amount,
// the day, who was paid and the category; nothing is saved until Save.
// Usage: node tests/e2e/receipt-reader.mjs [baseUrl]
import http from "node:http";
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const db = postgres(process.env.DATABASE_URL);
const fail = (msg) => {
  throw new Error(msg);
};
const ANSWER = { amount: 45.2, day: "2026-12-03", payee: "Shell", category: "Fuel" };
let asked = null;
const fake = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    asked = JSON.parse(body);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      id: "msg_test", type: "message", role: "assistant", model: asked.model,
      content: [{ type: "text", text: JSON.stringify(ANSWER) }],
      stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
    }));
  });
}).listen(4599);
const [{ biz }] = await db`select id as biz from businesses where booking_slug = 'woofers'`;
const before = (await db`select count(*)::int as n from expenses where business_id = ${biz}`)[0].n;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
try {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', "owner@example.com");
  await page.fill('input[name="password"]', "correct horse battery");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/today/);
  await page.goto(`${BASE}/expenses/new`);
  await page.locator('input[type="file"]').setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Read receipt" }).click();
  await page.waitForFunction(() => document.querySelector('input[name="payee"]')?.value === "Shell");
  const got = await page.evaluate(() => Object.fromEntries(["amount", "day", "payee", "category"].map((n) => [n, document.querySelector(`[name="${n}"]`).value])));
  if (got.amount !== "45.20" || got.day !== ANSWER.day || got.category !== "Fuel") fail(`fields: ${JSON.stringify(got)}`);
  const content = asked.messages[0].content;
  if (content[0].type !== "image" || !/^image\/(jpeg|png|webp)$/.test(content[0].source.media_type)) fail(`the photo should be sent: ${JSON.stringify(content[0]).slice(0, 120)}`);
  if (!asked.output_config?.format) fail("should ask for JSON (structured output)");
  if ((await db`select count(*)::int as n from expenses where business_id = ${biz}`)[0].n !== before) fail("nothing should be saved yet");
  console.log("✓ Read receipt fills amount, day, payee and category; nothing saved");
  console.log("receipt-reader: all good");
} finally {
  await browser.close();
  fake.close();
  await db.end();
}
