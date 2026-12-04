"use server";
import { redirect, RedirectType } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { sql } from "@/lib/db";
import { MAX_RECEIPT, receiptBytes, receiptType } from "@/lib/data/expenses";
import { isRealYmd, parseMoney } from "@/lib/format";
import { optionLabels } from "@/lib/data/options";
import { readReceipt, type ReceiptFields } from "@/lib/receipt-reader";

export type FormState = { error?: string } | undefined;

/**
 * Saves a new expense (id null) or changes one. The receipt comes as a data URL (the phone shrinks
 * photos first); "receipt" = "keep" leaves the saved one, "" removes it.
 */
export async function saveExpenseAction(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("reports");
  const amount = parseMoney(form.get("amount"));
  if (amount === null || amount <= 0 || amount > 100_000_000) return { error: "Type the amount." };
  const day = String(form.get("day") ?? "");
  if (!isRealYmd(day)) return { error: "Pick the day." };
  const category = String(form.get("category") ?? "").trim().slice(0, 60);
  if (!category) return { error: "Pick a category." };
  const payee = String(form.get("payee") ?? "").trim().slice(0, 80) || null;
  const note = String(form.get("note") ?? "").trim().slice(0, 500) || null;
  const repeat = form.get("repeat_monthly") === "on";
  const raw = String(form.get("receipt") ?? "");
  let receipt: Uint8Array | null = null;
  let type: string | null = null;
  if (raw && raw !== "keep") {
    receipt = receiptBytes(raw);
    type = receipt ? receiptType(receipt) : null;
    if (raw.length > MAX_RECEIPT * 1.4 || (receipt && receipt.length > MAX_RECEIPT)) return { error: "That file is over 2.5 MB." };
    if (!receipt || !type) return { error: "Use a photo (JPEG or PNG) or a PDF." };
  }
  const keep = raw === "keep";
  if (id) {
    const [e] = await sql<{ id: string }[]>`
      update expenses set amount_cents = ${amount}, day = ${day}, category = ${category}, payee = ${payee}, note = ${note},
        receipt = ${keep ? sql`receipt` : receipt}, receipt_type = ${keep ? sql`receipt_type` : type},
        repeat_monthly = case when series_id is null or series_id = id then ${repeat} else repeat_monthly end,
        series_id = case when ${repeat} and series_id is null then id else series_id end
      where id = ${id} and business_id = ${staff.businessId} returning id`
      // A monthly copy moved onto a month that already has one.
      .catch((err: { code?: string }) => { if (err.code === "23505") return "taken" as const; throw err; });
    if (e === "taken") return { error: "That month already has a copy of this expense." };
    if (!e) return { error: "Expense not found." };
  } else {
    const [e] = await sql<{ id: string }[]>`
      insert into expenses (business_id, day, amount_cents, category, payee, note, receipt, receipt_type, repeat_monthly, created_by)
      values (${staff.businessId}, ${day}, ${amount}, ${category}, ${payee}, ${note}, ${receipt}, ${type}, ${repeat}, ${staff.staffId})
      returning id`;
    if (repeat) await sql`update expenses set series_id = id where id = ${e.id}`;
  }
  revalidatePath("/expenses");
  redirect(`/expenses?month=${day.slice(0, 7)}`, RedirectType.replace);
}

export async function deleteExpenseAction(id: string) {
  const staff = await requirePermission("reports");
  const [e] = await sql<{ day: string }[]>`delete from expenses where id = ${id} and business_id = ${staff.businessId} returning day::text as day`;
  revalidatePath("/expenses");
  redirect(`/expenses?month=${(e?.day ?? "").slice(0, 7)}`, RedirectType.replace);
}

/** Reads the receipt with AI and returns the fields it found; nothing is saved. */
export async function readReceiptAction(form: FormData): Promise<ReceiptFields & { error?: string }> {
  const staff = await requirePermission("reports");
  const bytes = receiptBytes(String(form.get("receipt") ?? ""));
  const type = bytes ? receiptType(bytes) : null;
  if (!bytes || !type || bytes.length > MAX_RECEIPT) return { error: "Use a photo (JPEG or PNG) or a PDF." };
  const r = await readReceipt(bytes, type, await optionLabels(staff.businessId, "expense_category"));
  return r ?? { error: "Could not read that receipt." };
}
