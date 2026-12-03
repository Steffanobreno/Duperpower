// Form screens of the owner app at iPhone size: page/console errors, 5xx responses, load time and layout
// problems (sideways scroll, controls under 44px or cut off, submit hidden under the tab bar, text
// overflowing its box, fixed elements covering inputs). Prints a table; fails if anything is found.
// Run after slice.mjs. Needs DATABASE_URL. Usage: node tests/e2e/forms-audit.mjs [baseUrl]
import { chromium, devices } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const SLOW_MS = Number(process.env.SLOW_MS ?? 4000);
const db = postgres(process.env.DATABASE_URL ?? "postgres://postgres@127.0.0.1:5433/woofers", { max: 1 });
const [appt] = await db`select a.id, a.client_id, (select id from pets p where p.client_id = a.client_id limit 1) as pet_id
  from appointments a where a.status = 'completed' order by a.created_at limit 1`;
const [svc] = await db`select id from services order by created_at limit 1`;
const [staff] = await db`select id from staff order by created_at limit 1`;
const [{ day }] = await db`select to_char((now() at time zone timezone)::date + 3, 'YYYY-MM-DD') as day
  from businesses order by created_at limit 1`;
await db.end();
if (!appt || !svc || !staff) { console.error("Run slice.mjs first"); process.exit(1); }

const screens = [
  ["new client", "/clients/new"],
  ["edit client", `/clients/${appt.client_id}/edit`],
  ["add pet", `/clients/${appt.client_id}/pets/new`],
  ["edit pet", `/clients/${appt.client_id}/pets/${appt.pet_id}`],
  ["new visit", `/appointments/new?client=${appt.client_id}`],
  ["visit services", `/appointments/${appt.id}/services`],
  ["reschedule", `/appointments/${appt.id}?rs=${day}#reschedule`],
  ["repeat", `/appointments/${appt.id}/repeat`],
  ["waitlist add", `/waitlist/new?client=${appt.client_id}`],
  ["block time", "/calendar/block"],
  ["checkout", `/appointments/${appt.id}/checkout`],
  ["new receipt", "/receipts/new"],
  ["settings business", "/settings/business"],
  ["settings booking", "/settings/booking"],
  ["settings messages", "/settings/messages"],
  ["settings service", `/settings/services/${svc.id}`],
  ["settings team", "/settings/team"],
  ["team member", `/settings/team/${staff.id}`],
  ["new campaign", "/marketing/new"],
];

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
});
const ctx = await browser.newContext({ ...devices["iPhone 13"] });
const page = await ctx.newPage();
let errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 120)}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text().slice(0, 120)}`); });
page.on("response", (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });

await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', "owner@example.com");
await page.fill('input[name="password"]', "correct horse battery");
await page.click('button[type="submit"]');
await page.waitForURL(/\/today/);

// Runs in the page: returns a list of layout problems.
function audit() {
  const out = [];
  const vw = window.innerWidth;
  const label = (e) => `${e.tagName.toLowerCase()}${e.name ? `[${e.name}]` : ""}${e.id ? "#" + e.id : ""} "${(e.innerText || e.value || e.getAttribute("aria-label") || "").trim().slice(0, 24)}"`;
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !e.closest("[hidden],[inert]") && !(e.closest("details:not([open])") && !e.closest("summary")); };
  if (document.documentElement.scrollWidth > vw) out.push(`sideways scroll (${document.documentElement.scrollWidth} > ${vw})`);
  const tab = document.querySelector('nav[aria-label="Main"]');
  const tabTop = tab ? tab.getBoundingClientRect().top : innerHeight;
  const controls = [...document.querySelectorAll("button, input, select, textarea")].filter((e) => {
    if (!vis(e) || e.closest("nav[aria-label='Main']")) return false;
    if (e.matches("input[type=hidden],input[type=checkbox],input[type=radio],input[type=file]")) return false;
    // Hidden-by-design inputs (sr-only or inside a label that is the real target).
    return e.getBoundingClientRect().width > 1;
  });
  for (const e of controls) {
    const r = e.getBoundingClientRect();
    if (r.height < 43.5 && e.innerText?.trim() !== "←") out.push(`short ${Math.round(r.height)}px: ${label(e)}`);
    if (r.right > vw + 1 || r.left < -1) out.push(`cut off: ${label(e)}`);
  }
  for (const e of document.querySelectorAll("label, button, a, th, legend, summary, h1, h2, h3, p, span")) {
    if (!vis(e) || e.closest("nav[aria-label='Main']")) continue;
    const s = getComputedStyle(e);
    if (s.display === "inline" || /auto|scroll|hidden|clip/.test(s.overflowX)) continue;
    if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) out.push(`text overflows: ${label(e)}`);
  }
  // A fixed or sticky element (not the tab bar) must not sit on top of a control.
  scrollTo(0, 0);
  for (const e of controls) {
    e.scrollIntoView({ block: "center" });
    const r = e.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (top && top !== e && !e.contains(top) && !top.contains(e) && !(e.labels && [...e.labels].some((l) => l.contains(top))))
      out.push(`covered by ${top.tagName.toLowerCase()}.${String(top.className).slice(0, 40)}: ${label(e)} ${e.outerHTML.slice(0, 90)}`);
  }
  scrollTo(0, document.documentElement.scrollHeight);
  const subs = controls.filter((e) => e.matches("[type=submit]") || (e.tagName === "BUTTON" && !e.type));
  const last = subs.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
  if (last && last.getBoundingClientRect().bottom > tabTop + 1) out.push(`submit under tab bar: ${label(last)} ${last.outerHTML.slice(0, 90)}`);
  return out;
}

const rows = [];
let bad = 0;
for (const [name, path] of screens) {
  errors = [];
  const t0 = Date.now();
  let status = 0;
  try { status = (await page.goto(`${BASE}${path}`, { waitUntil: "networkidle", timeout: 30000 }))?.status() ?? 0; }
  catch (e) { errors.push(`load: ${e.message.slice(0, 80)}`); }
  const ms = Date.now() - t0;
  await page.waitForTimeout(300);
  const layout = await page.evaluate(audit).catch((e) => [`audit failed: ${e.message.slice(0, 80)}`]);
  if (status >= 400 || (!status && !errors.length)) errors.push(`status ${status}`);
  const found = [...errors, ...layout, ...(ms > SLOW_MS ? [`slow ${ms}ms`] : [])];
  rows.push({ screen: name, ms, problems: found.length });
  if (found.length) { bad += found.length; console.log(`\n${name} ${path}`); for (const f of [...new Set(found)].slice(0, 12)) console.log(`  - ${f}`); }
}
console.log("\n" + "screen".padEnd(20) + "load ms".padStart(8) + "  problems");
for (const r of rows) console.log(r.screen.padEnd(20) + String(r.ms).padStart(8) + `  ${r.problems}`);
await browser.close();
if (bad) { console.error(`\nFAIL: ${bad} problem(s)`); process.exit(1); }
console.log("\nAll form screens clean.");
