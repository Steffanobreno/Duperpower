import "server-only";
import type { StaffContext } from "../auth";
import { sql } from "../db";

// The business's expenses (fuel, insurance, van repairs…), with the invoice photo or PDF, and
// monthly repeats. Profit on the Reports pages is collected − these.

export type Expense = {
  id: string; day: string; amount_cents: number; category: string; payee: string | null; note: string | null;
  has_receipt: boolean; repeat_monthly: boolean; series_id: string | null;
};

/** A receipt is a photo (JPEG, PNG, WebP) or a PDF, up to 2.5 MB; the type comes from its first bytes. */
export const MAX_RECEIPT = 2_500_000;
export function receiptType(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  return null;
}

const COLS = sql`id, day::text as day, amount_cents, category, payee, note, receipt is not null as has_receipt, repeat_monthly, series_id`;

export function monthExpenses(staff: StaffContext, month: string) {
  return sql<Expense[]>`select ${COLS} from expenses
    where business_id = ${staff.businessId} and to_char(day, 'YYYY-MM') = ${month} order by day desc, created_at desc`;
}

export async function getExpense(staff: StaffContext, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [e] = await sql<Expense[]>`select ${COLS} from expenses where id = ${id} and business_id = ${staff.businessId}`;
  return e ?? null;
}

export async function receiptOf(staff: StaffContext, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [r] = await sql<{ receipt: Buffer | null; receipt_type: string | null }[]>`
    select receipt, receipt_type from expenses where id = ${id} and business_id = ${staff.businessId}`;
  return r?.receipt ? { data: r.receipt, type: r.receipt_type ?? "application/octet-stream" } : null;
}

/**
 * Adds every monthly copy that's due: from the month after the first one up to this month (in
 * the business's time zone), on the same day of the month or the last day of shorter months, and
 * only once that day has come. Each series remembers the last month it reached (repeat_through),
 * so a copy the owner deleted or moved isn't added again. Copies don't carry the receipt.
 */
export async function runRecurringExpenses() {
  const rows = await sql<{ id: string }[]>`
    with s as (
      select e.*, (now() at time zone b.timezone)::date as today,
             coalesce(e.repeat_through, date_trunc('month', e.day)::date) as done
      from expenses e join businesses b on b.id = e.business_id
      where e.repeat_monthly and e.series_id = e.id),
    due as (
      select s.*, (m::date + least(extract(day from s.day)::int,
                     extract(day from (m + interval '1 month' - interval '1 day'))::int) - 1) as copy_day
      from s, generate_series(s.done + interval '1 month', date_trunc('month', s.today), interval '1 month') m),
    added as (
      insert into expenses (business_id, day, amount_cents, category, payee, note, series_id, created_by)
      select business_id, copy_day, amount_cents, category, payee, note, id, created_by from due where copy_day <= today
      on conflict do nothing
      returning id),
    marked as (
      update expenses e set repeat_through = d.last
      from (select id, max(date_trunc('month', copy_day))::date as last from due where copy_day <= today group by id) d
      where e.id = d.id)
    select id from added`;
  return rows.length;
}

/** The bytes of a receipt sent as a data URL (any type: receiptType() decides), or null. */
export function receiptBytes(dataUrl: string): Uint8Array | null {
  const m = dataUrl.match(/^data:[\w.+/-]*;base64,([A-Za-z0-9+/=]+)$/);
  if (!m || m[1].length > MAX_RECEIPT * 1.4) return null;
  return new Uint8Array(Buffer.from(m[1], "base64"));
}

/** The expenses between two days (inclusive), oldest first: the report file lists them. */
export function rangeExpenses(staff: StaffContext, from: string, to: string) {
  return sql<Expense[]>`select ${COLS} from expenses
    where business_id = ${staff.businessId} and day between ${from} and ${to} order by day, created_at`;
}
