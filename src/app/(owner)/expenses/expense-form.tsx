"use client";
import { useActionState, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Button, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { blobToDataUrl, resizeImage } from "@/lib/resize-image";
import type { Expense } from "@/lib/data/expenses";
import type { FormState } from "./actions";

const MAX = 2_500_000;

/**
 * Add or change an expense: amount, day, category, who was paid, a note, the invoice (a photo is
 * shrunk on the phone; a PDF goes as it is, up to 2.5 MB) and "Repeats every month".
 */
export function ExpenseForm({ action, deleteAction, categories, initial, today, copyOf, reader }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  deleteAction?: () => Promise<void>;
  categories: string[];
  initial?: Expense | null;
  today: string;
  /** The first day of the series, when this is one of its monthly copies. */
  copyOf?: string | null;
  /** Reads a receipt with AI and returns the fields it found (only when it's set up). */
  reader?: ((f: FormData) => Promise<{ amount?: number; day?: string; payee?: string; category?: string; error?: string }>) | null;
}) {
  const { t } = useT();
  const [state, formAction, pending] = useActionState(action, undefined);
  const [receipt, setReceipt] = useState(initial?.has_receipt ? "keep" : "");
  const [fileError, setFileError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [reading, setReading] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const cats = initial && !categories.includes(initial.category) ? [...categories, initial.category] : categories;

  async function pick(file: File | undefined) {
    setFileError(null);
    if (!file) return;
    try {
      if (file.type.startsWith("image/")) {
        setReceipt(await blobToDataUrl(await resizeImage(file, 1800, 0.85)));
      } else if (file.type === "application/pdf") {
        if (file.size > MAX) throw new Error(t("That file is over 2.5 MB."));
        setReceipt(await blobToDataUrl(file));
      } else {
        throw new Error(t("Use a photo (JPEG or PNG) or a PDF."));
      }
    } catch (e) {
      setReceipt(initial?.has_receipt ? "keep" : "");
      setFileError((e as Error).message || t("Use a photo (JPEG or PNG) or a PDF."));
    }
  }

  async function read() {
    if (!reader || !receipt || receipt === "keep" || !form.current) return;
    setReading(true);
    const data = new FormData();
    data.set("receipt", receipt);
    const r = await reader(data).catch(() => ({ error: t("Could not read that receipt.") }));
    setReading(false);
    if ("error" in r && r.error) return setFileError(r.error);
    const f = form.current;
    const set = (name: string, v: string | undefined) => {
      const el = f.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
      if (el && v) el.value = v;
    };
    set("amount", "amount" in r && r.amount ? r.amount.toFixed(2) : undefined);
    set("day", "day" in r ? r.day : undefined);
    set("payee", "payee" in r ? r.payee : undefined);
    if ("category" in r && r.category && cats.includes(r.category)) set("category", r.category);
  }

  return (
    <form ref={form} action={formAction} className="space-y-4">
      {state?.error && <Notice kind="error">{t(state.error)}</Notice>}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Amount")}>
          <Input name="amount" inputMode="decimal" required defaultValue={initial ? (initial.amount_cents / 100).toFixed(2) : ""} placeholder="0.00" />
        </Field>
        <Field label={t("Day")}>
          <Input name="day" type="date" required defaultValue={initial?.day ?? today} />
        </Field>
      </div>
      <Field label={t("Category")}>
        <Select name="category" defaultValue={initial?.category ?? cats[0]}>
          {cats.map((c) => <option key={c} value={c}>{t(c)}</option>)}
        </Select>
      </Field>
      <Field label={t("Paid to (optional)")}>
        <Input name="payee" maxLength={80} defaultValue={initial?.payee ?? ""} placeholder={t("Shell, Geico, Chewy…")} />
      </Field>
      <Field label={t("Note (optional)")}>
        <Textarea name="note" maxLength={500} defaultValue={initial?.note ?? ""} />
      </Field>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">{t("Invoice or receipt (optional)")}</legend>
        <input type="hidden" name="receipt" value={receipt} />
        <label className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-dashed border-line bg-surface px-4 text-sm font-semibold text-brand">
          {receipt ? t("Replace the photo or PDF") : t("Add a photo, screenshot or PDF")}
          <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        {receipt && !fileError && (
          <p className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-semibold text-success">{t("Receipt attached")}</span>
            {receipt === "keep" && initial && <a href={`/expenses/${initial.id}/receipt`} target="_blank" className="font-semibold text-brand">{t("Open")}</a>}
            <button type="button" className="min-h-11 font-semibold text-danger" onClick={() => setReceipt("")}>{t("Remove")}</button>
          </p>
        )}
        {fileError && <Notice kind="error">{fileError}</Notice>}
        {reader && receipt && receipt !== "keep" && (
          <Button type="button" kind="secondary" onClick={read} disabled={reading}>
            {reading ? t("Reading…") : t("Read receipt")}
          </Button>
        )}
      </fieldset>

      {copyOf ? (
        <p className="text-sm text-muted">{t("A monthly copy of the expense from {day}.", { day: copyOf })}</p>
      ) : (
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input type="checkbox" name="repeat_monthly" defaultChecked={initial?.repeat_monthly} className="size-5" />
          {t("Repeats every month (insurance, phone, software…)")}
        </label>
      )}

      <Button type="submit" className="w-full" disabled={pending}>{pending ? t("Saving…") : t("Save expense")}</Button>
      {deleteAction && (
        confirming ? (
          <div className="flex gap-2">
            <Button type="button" kind="secondary" className="flex-1" onClick={() => setConfirming(false)}>{t("Keep it")}</Button>
            <Button type="submit" formAction={deleteAction} className="flex-1 !bg-danger">{t("Yes, delete")}</Button>
          </div>
        ) : (
          <Button type="button" kind="secondary" className="w-full !text-danger" onClick={() => setConfirming(true)}>{t("Delete expense")}</Button>
        )
      )}
    </form>
  );
}
