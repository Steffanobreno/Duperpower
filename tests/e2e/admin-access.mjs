// Only the app's admins see the dashboard, even when a page is asked for on its own (the way the
// browser asks when only the page changes, which skips the layout and any check living there), and
// nobody can take an address of ADMIN_EMAILS that has no account yet. Run after slice.mjs, with
// DATABASE_URL, and ADMIN_EMAILS=owner@example.com,future-admin@example.com on the server.
// Usage: node tests/e2e/admin-access.mjs [baseUrl]
import { chromium } from "playwright";
import { BASE, biz, db, fail, step } from "./_owner.mjs";

const FUTURE = "future-admin@example.com";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium" });
const newPage = async () => {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  p.setDefaultTimeout(15_000);
  return p;
};
const signUp = async (page, business, email) => {
  await page.goto(`${BASE}/signup`);
  await page.getByLabel("Business name").fill(business);
  await page.getByLabel("Your name").fill("Maya");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("bubbles bubbles 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create my account" }).click();
};
const accounts = async () => (await db`select count(*)::int as n from users where email = ${FUTURE}`)[0].n;
const [{ name: secret }] = await db`select name from businesses where id = ${biz}`;
const PAGES = { "/admin": "Receita mensal", "/admin/businesses": secret, [`/admin/b/${biz}`]: secret, "/admin/codes": "Códigos e indicações", "/admin/help": "Respostas que ajudaram", "/admin/errors": "Erros no servidor" };
const asked = new Map(); // path → the browser's own request for that page alone

try {
  const admin = await newPage();
  await admin.goto(`${BASE}/login`);
  await admin.fill('input[name="email"]', "owner@example.com");
  await admin.fill('input[name="password"]', "correct horse battery");
  await admin.click('button[type="submit"]');
  await admin.waitForURL(/\/today/);
  admin.on("request", (r) => r.headers().rsc && asked.set(new URL(r.url()).pathname, { url: r.url(), headers: r.headers() }));
  await admin.goto(`${BASE}/admin/errors`);
  for (const path of ["/admin", "/admin/businesses", `/admin/b/${biz}`, "/admin/codes", "/admin/help", "/admin/errors"]) {
    if (path === "/admin/errors") await admin.goto(`${BASE}/admin`); // the browser already had it
    await admin.locator(`a[href="${path}"]`).first().click();
    await admin.waitForURL(`${BASE}${path}`);
    await admin.getByText(PAGES[path]).first().waitFor();
    if (!asked.has(path)) fail(`no page-only request seen for ${path}`);
  }
  step("the admin gets every page");

  const maya = await newPage();
  const mail = `maya${Date.now()}@example.com`;
  await signUp(maya, "Bubbles Dog Spa", mail);
  await maya.waitForURL(/\/welcome/);
  const leaks = [];
  for (const [path, text] of Object.entries(PAGES)) {
    const { url, headers } = asked.get(path);
    const { cookie: _, ...rest } = headers;
    if ((await (await maya.context().request.get(url, { headers: rest })).text()).includes(text)) leaks.push(path);
    if ((await maya.goto(`${BASE}${path}`)).status() !== 404) leaks.push(`${path} (opened)`);
  }
  if (leaks.length) fail(`a groomer got ${leaks.join(", ")}`);
  step("another groomer gets none of them, not even the page asked for on its own");

  const thief = await newPage();
  await signUp(thief, "Not The Admin", FUTURE);
  await thief.getByText("There's already an account with that email. Log in instead.").or(thief.getByText(/first/i)).first().waitFor();
  if (await accounts()) fail("a stranger signed up with an admin's address");
  step("nobody can sign up with an admin address that has no account yet");

  await maya.goto(`${BASE}/settings/account`);
  await maya.locator('input[name="email"]').fill(FUTURE);
  await maya.locator("form").filter({ has: maya.locator('input[name="email"]') }).locator('button[type="submit"]').click();
  await maya.getByText("Another login already uses that email.").waitFor();
  if (await accounts()) fail("a groomer changed their login to an admin's address");
  step("nor change their login to it");

  const [m] = await db`select s.business_id from staff s join users u on u.id = s.user_id where u.email = ${mail}`;
  const [g] = await db`insert into staff (business_id, name, role) values (${m.business_id}, 'Helper', 'groomer') returning id`;
  await maya.goto(`${BASE}/settings/team/${g.id}`);
  const login = maya.locator("form").filter({ has: maya.locator('input[name="password"]') });
  await login.locator('input[name="email"]').fill(FUTURE);
  await login.locator('input[name="password"]').fill("bubbles bubbles 2");
  await login.locator('button[type="submit"]').click();
  await maya.getByText("Another login already uses that email.").waitFor();
  if (await accounts()) fail("a team member got a login with an admin's address");
  step("nor give it to a team member");
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
