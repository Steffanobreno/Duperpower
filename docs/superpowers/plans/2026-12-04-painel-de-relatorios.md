# Reports Dashboard, Goals and Expenses — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `/reports` into a clean, tappable dashboard (one page per statistic), with goals, a projection, expenses and profit, and the booking funnel.

**Architecture:** Server-rendered pages with hand-drawn SVG charts; every tap is a link (`/reports/<stat>?period=…&slice=…`). The data lives in `src/lib/data/stats.ts`, `goals.ts` and `expenses.ts`, and reuses the money rules of `report()` (payments are counted on their visit's day; expected = the sum of `appointment_services.price_cents` on visits whose status is in `LIVE`). One migration adds goals, expenses and page views.

**Tech Stack:** Next.js 16 App Router (server actions; a `"use server"` file exports only actions), postgres.js, Tailwind tokens, `@anthropic-ai/sdk` (optional receipt reading), Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-04-painel-de-relatorios-design.md`

## Global Constraints
- **No chart library:** the charts are SVG drawn on the server.
- **Totals that match:** the sum of the slices equals the measure of each view (Recebido / Esperado / cachorros), and the numbers are the same as `report()` today.
- **Clean home:**
  - `/reports` shows only the period chips, the top card (with goal and projection), the grid of cards, PDF/Excel and "Add expense";
  - each card opens `/reports/<stat>` in the same period.
- **Permission:** reports pages and expenses use `staff.can.reports` (`requirePermission("reports")`).
- **Translations:** every new owner phrase goes through `t()`, `node scripts/owner-keys.mjs`, and lines appended to the 19 language files. `node tests/i18n-check.mjs` must pass.
- **The owner's AI choice:** receipt reading only appears when `ANTHROPIC_API_KEY` is set; nothing is saved without the owner's confirmation.
- **Accessibility:** `a11y.mjs` passes, every slice has a text name, and touch targets are ≥ 44px (or `data-compact` with ≥ 24px).

## Review Focus
1. **Empty period (no visits or payments):** every page shows an empty state, with no division by zero (avg ticket, margin, % of goal) → covered by the empty-period test in Task 9.
2. **Future period:** the cards show Expected, the payment view shows "Nothing collected yet", and the projection is hidden → Task 9, `next_week`.
3. **Monthly expense on the 31st:** it is created on the last day of shorter months, and running the job twice doesn't duplicate it → Task 6 test.
4. **Receipt bigger than 5 MB, or not an image/PDF:** clear refusal, nothing saved → Task 6 test.
5. **Visit with no ZIP, and a ZIP in two Areas:** "No information" and the first area in alphabetical order; the sum still matches → Task 3 test.

---

### Task 1: New periods and the previous period
**Files:** Modify `src/lib/report-period.ts`. Test: `tests/report-period.test.mjs` (`npx tsx`).
**Produces:**
- `PERIODS` gains `last_week`, `week_before`, `last15`, `next_week`, `next15`, ordered: today, week, last_week, week_before, last15, next_week, next15, month, last30, year.
- `previousRange(from: string, to: string): [string, string]`: the same number of days, ending the day before `from`.
- `isFuture(from: string, today: string): boolean`.

- [ ] Test: with today = 2026-12-04 (a Friday):
  - last_week → [2026-11-23, 2026-11-29]; week_before → [2026-11-16, 2026-11-22];
  - last15 → [2026-11-20, 2026-12-04]; next_week → [2026-12-07, 2026-12-13]; next15 → [2026-12-05, 2026-12-19];
  - previousRange("2026-12-01", "2026-12-31") → [2026-10-31, 2026-11-30];
  - a year boundary: today 2027-01-02, last_week → [2026-12-21, 2026-12-27].
- [ ] Implement, run, commit.

### Task 2: Charts and slices
**Files:**
- Create `src/lib/slices.ts`, `src/components/charts/donut.tsx`, `src/components/charts/bars.tsx`.
- Test: `tests/slices.test.mjs`.

**Produces:**
- `type Slice = { key: string; label: string; value: number; count: number; color: string }`.
- `toSlices(rows: {key,label,value,count,color?}[], opts?: {max?: number /*6*/; otherBelow?: number /*0.04*/; otherLabel: string}): Slice[]`:
  - sorted by value, descending;
  - slices below `otherBelow` are merged into `key:"other"` only when there are more than `max`;
  - missing colors come from `CHART_COLORS` (6 fixed colors, readable in the light and dark themes, in `src/lib/slices.ts`).
- `<Donut slices total center={ReactNode} href={(key)=>string} active?={key} label={string} />`:
  - a 220px SVG, ring 28px wide;
  - each arc is an `<a>` with `aria-label="{label}, {value}, {pct}%"`;
  - the legend under the donut has color, name, value and %, with each row a link;
  - the active slice keeps full opacity and the others drop to 35%;
  - with total 0, a gray ring.
- `<Bars items={{label, value, href?, highlight?}[]} goal?={number} format={(n)=>string} />`: SVG bars with an optional dashed goal line; each bar is a link when it has an `href`.
- [ ] Test `toSlices`: 8 rows where 2 are < 4% → 7 slices ending in "Other", and the sum is unchanged; 5 rows → no "Other"; a total of 0 → an empty list.
- [ ] Implement, run, commit.

### Task 3: Statistics data
**Files:** Create `src/lib/data/stats.ts`. Test: via Task 9's e2e test.

**Consumes:** `LIVE`, `dayRangeUtc`, `toSlices`.

**Produces** (all `(staff: StaffContext, from: string, to: string)`, money in cents):
- `type View = "payment" | "booked" | "found" | "service" | "size" | "region" | "clients" | "expenses"`.
- `breakdown(staff, from, to, view): Promise<Slice[]>`:
  - **payment:** amount + tip per `payments.method`;
  - **booked:** `appointments.source`, online / manual;
  - **found:** `clients.referral_source`; null → `key:"none"`;
  - **service:** `appointment_services.name`;
  - **size:** count of `appointment_pets` by `pets.size_class`; null → none; `value` = dogs;
  - **region:** the visit's ZIP → the first `service_areas` row containing it, by name, using the area's color; no ZIP → none; outside every area → `key:"outside"`. With no areas at all, by ZIP.
  - **clients:** new / returning / loyal, as the spec defines them;
  - **expenses:** by category.
  - Visits use `LIVE` and expected; payment uses collected.
- `sliceItems(staff, from, to, view, key): Promise<{id: string; href: string; when: Date; title: string; sub: string; value: number}[]>`: visits (or payments, or expenses) in that slice, newest first, at most 100.
- `ticketStats(...)`: `{avg, min:{value,href,title}|null, max:{…}|null, bands: {label,count}[]}`, over completed visits with a payment. Bands: <$50, 50–100, 100–150, 150–200, 200+.
- `tipStats(...)`: `{total, pct, topTippers:{id,name,total,avg,visits}[] /*10*/, byMethod:{method,avg}[]}`.
- `series(staff, unit: "week"|"month", n: number, endDay: string): Promise<{start: string; collected: number; expected: number}[]>`: the n units ending at `endDay`, for the comparisons.
- `cardSummary(staff, from, to)`: the numbers on the home cards for the period and the previous one: `{collected, expected, tips, avgTicket, dogs, appts, newClients, noShowPct, occupancy, expenses, profit, margin|null, topService|null}` for `{now, before}`.
- `funnel(...)`: `{views, started, booked}`.
- `topZips(...)`: up to 10 `{zip, visits, expected, collected}`.
- `lostClients(staff)`: clients whose last visit is older than 2× their usual interval (default 42 days), up to 20.
- [ ] Implement. `npx tsc --noEmit` is clean; commit.

### Task 4: Migration and goals
**Files:**
- Create `db/migrations/0060_dashboard.sql`, `src/lib/data/goals.ts`, `src/app/(owner)/reports/actions.ts`.
- Modify `src/lib/data/options.ts`: `OPTION_KINDS.expense_category`, with defaults Fuel, Insurance, Vehicle maintenance, Supplies, Phone & software, Other.

**Migration:**
- `business_goals(business_id, month text 'yyyy-mm', revenue_cents int, primary key(business_id, month))`;
- `expenses` (columns as in the spec, plus `receipt bytea check (octet_length ≤ 5_000_000)`, `receipt_type text`, `series_id uuid`, `repeat_monthly bool default false`, `deleted_at` none: real delete), with an index on (business_id, day);
- `booking_page_views(business_id, day date, views int, primary key(business_id, day))`;
- add `'expense_category'` to the `option_lists_kind_check` constraint;
- RLS enabled on the new tables, as in the other migrations.

**Produces:**
- `goalFor(staff, month: string): Promise<number | null>`: falls back to the latest earlier month.
- `setGoalAction(month: string, form: FormData)`: field `goal` in dollars.
- `projection(staff, today: string): Promise<{collected, booked, estimate, total}>`, as the spec defines it. Working days come from `workingHoursFor` and `closedDays`.
- `workingDaysLeft(staff, today): Promise<number>`.
- [ ] Apply the migration locally (`npm run db:migrate`). Commit.

### Task 5: Clean Reports home and the stat pages
**Files:**
- Rewrite `src/app/(owner)/reports/page.tsx`.
- Create `src/app/(owner)/reports/[stat]/page.tsx` and `src/app/(owner)/reports/stat-pages.tsx` (a registry: key → title + render).
- Create `src/components/charts/stat-card.tsx`.

**Home:**
- the period chips (horizontal scroll);
- the top card: navy; Collected large, or Expected for a future period; ▲▼ % vs `previousRange`; tips and expected below;
  - the goal ring when the period sits inside one month, plus "Set goal", which opens a small form posting to `setGoalAction`;
  - "On track to ~$X" only when the period contains today;
- the grid of `StatCard` (label, value, ▲▼ %, href) for revenue, ticket, tips, payments, services, clients, sources, regions, dogs, appointments, expenses;
- PDF / Excel / "Add expense".
- The old sections move to the stat pages: the bucket table → revenue; payment methods → payments; top clients → clients; the Money/Appointments rows → appointments.

**`/reports/[stat]`:** an unknown stat → `notFound()`; `PageHeader` back → `/reports?<rangeQuery>`; the period chips are kept.
- **revenue:** `Bars` per bucket; "Weeks" (`series` week 8) and "Months" (month 12) with the goal line; this year vs last year, month by month (two bar colors).
- **ticket:** avg / min / max (min and max link to the visit); the bands as `Bars`.
- **tips:** total and %; a top tippers list; average by method.
- **payments:** `Donut` for payment, with the `?slice=` list; the unpaid list.
- **services:** `Donut` for service, plus a ranking.
- **clients:** `Donut` for clients; top clients by spend; lost clients.
- **sources:** `Donut` booked, `Donut` found, and a funnel strip (3 steps with %).
- **regions:** `Donut` region; top ZIPs.
- **dogs:** `Donut` size; top 10 breeds.
- **appointments:** booked, finished, cancelled, no-show, occupancy, "% with next visit booked".
- **expenses:** `Donut` expenses; profit, margin; month-by-month bars (collected vs expenses), with a link to `/expenses`.
- [ ] Implement, then `npx tsc --noEmit` and eslint. Commit.

### Task 6: Expenses
**Files:**
- Create `src/lib/data/expenses.ts`, `src/app/(owner)/expenses/{page.tsx,new/page.tsx,[id]/page.tsx,actions.ts,expense-form.tsx}`, `src/app/(owner)/expenses/[id]/receipt/route.ts`.
- Modify `src/components/side-menu.tsx` (an "Expenses" item under Finance & reports, `perm: "reports"`) and `src/app/api/cron/messages/route.ts` (calls `runRecurringExpenses()`).
- Test: `tests/e2e/expenses.mjs`.

**Produces:**
- `saveExpenseAction(id: string | null, _: FormState, form: FormData)`, `deleteExpenseAction(id: string)`, with fields amount, day, category, payee, note, receipt (file), repeat_monthly.
- After saving → `/expenses?month=yyyy-mm&done=expense` (the DoneToast pattern).
- `runRecurringExpenses(today?: Date)`: for each series with `repeat_monthly`, it inserts this month's copy on `min(original day-of-month, last day of the month)` if none exists for that month and series. Idempotent.
- The receipt route serves the bytes with their type, only to staff of the business who can see reports.

**List:** month nav ‹ ›, the total, a total per category, rows with 📎 when there is a receipt; an empty state with "Add expense".
- [ ] Test `expenses.mjs`:
  1. add Fuel $45.20 with a PNG receipt → it shows in the list, and the receipt opens (200, image/png);
  2. edit it to $50 and delete it;
  3. add Insurance $120 on the 31st, repeating → call `/api/cron/messages` with `CRON_SECRET` twice → exactly one copy next month, on its last day;
  4. upload a 6 MB file or a .txt → refused with a message, nothing saved;
  5. `/reports/expenses` this month shows Insurance, and profit = collected − expenses.
- [ ] Implement, run, commit.

### Task 7: Funnel views
**Files:** Modify `src/app/book/[slug]/page.tsx` (or wherever the booking page component lives).
- [ ] Inside the page, out of band (`inBackground`): `insert into booking_page_views … on conflict do update set views = views + 1`, skipped when the user-agent matches `/bot|crawl|spider|preview/i`. Test (in `reports-dashboard.mjs`): opening `/book/woofers` raises today's views by 1; with the UA "Googlebot" it doesn't.
- [ ] Commit.

### Task 8: Read receipt (optional AI)
**Files:** Create `src/lib/receipt-reader.ts`; modify `expense-form.tsx` and the expenses `actions.ts`.

**Produces:**
- `receiptReaderOn = () => !!process.env.ANTHROPIC_API_KEY`;
- `readReceipt(bytes: Buffer, type: string): Promise<{amount?: number; day?: string; payee?: string; category?: string}>`:
  - the Anthropic SDK (like `src/lib/help/assistant.ts`), `baseURL` from `ANTHROPIC_BASE_URL` when set (tests);
  - an image/PDF block plus a JSON-only instruction, with the category chosen from the business's list.
- `readReceiptAction(form: FormData)` returns those fields; the form fills them in and the owner saves.
- [ ] Test (in `expenses.mjs`): with `ANTHROPIC_BASE_URL` pointing to a local fake that answers `{"amount":45.2,"day":"2026-12-03","payee":"Shell","category":"Fuel"}`, the button fills the four fields. Without the key, the button doesn't appear.
- [ ] Commit.

### Task 9: Export, translations and the final tests
**Files:**
- Modify `src/lib/report-export.ts` (an expenses section, plus profit, in PDF and CSV) and `tests/e2e/a11y.mjs` (add `/reports/revenue`, `/reports/payments?slice=…`, `/expenses`, `/expenses/new`).
- Update `kpis.mjs` / `reports-by-visit.mjs` / `look.mjs` where they read sections that moved.
- Create `tests/e2e/reports-dashboard.mjs`.

- [ ] `reports-dashboard.mjs` (after `slice.mjs`):
  - **seed** last week: 3 visits with known services (Bath $80, Full groom $120 ×2), paid in cash $80 + card $120 (+$20 tip) + Zelle $120, one with an online source, sizes small/large/none, ZIPs in and out of an area, and one with no ZIP;
  - **last week:**
    - the home card Collected = $340 and the Expected card = $320;
    - every donut's legend sums to its measure;
    - tapping "Card" lists 1 payment of $140;
    - ticket min $80 / max $140;
    - the top tipper is that client;
  - **next week, with one booked visit:** the card shows Expected, and payments shows "Nothing collected yet";
  - **an empty period** (`from=to=` a far date): no errors, empty states;
  - **goal:** set $1000 for this month → the ring shows its %;
  - **funnel:** see Task 7.
- [ ] Translations: `node scripts/owner-keys.mjs`, append the new keys to the 19 files, `node tests/i18n-check.mjs`.
- [ ] Full suite: the isolated runner; app-open/offline on a production build; remove-client after booking.
- [ ] Update `docs/pendencias.md` (waiting for "pode publicar") and commit/push.
