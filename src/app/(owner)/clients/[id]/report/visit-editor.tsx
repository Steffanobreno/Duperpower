"use client";
import { useActionState, useState } from "react";
import { useT } from "@/components/i18n";
import { ActionForm } from "@/components/action-form";
import { Button, Input, Notice } from "@/components/ui";
import type { ReportLine } from "@/lib/data/client-report";
import type { ReportEditState } from "./actions";

const dollars = (c: number) => (c / 100).toFixed(2);

/** "Edit values" on a visit of the client report: each service's price and the tip, saved at once. */
export function VisitEditor({ action, lines, tips, canTip }: {
  action: (state: ReportEditState, form: FormData) => Promise<ReportEditState>;
  lines: ReportLine[]; tips: number; canTip: boolean;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, undefined);
  const [seen, setSeen] = useState(state);
  // Saved: close the editor (the numbers above are already the new ones).
  if (state !== seen) {
    setSeen(state);
    if (state?.saved) setOpen(false);
  }
  if (!open) {
    return (
      <button type="button" data-compact onClick={() => setOpen(true)} className="text-sm font-semibold text-brand">
        {t("Edit values")}
      </button>
    );
  }
  return (
    <ActionForm action={formAction} className="mt-2 space-y-2 rounded-xl bg-soft p-3">
      {state?.error && <Notice kind="error">{t(state.error)}</Notice>}
      {lines.map((l) => (
        <label key={l.id} className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0 flex-1 truncate">{l.pet}: {l.name}</span>
          <span className="flex w-32 shrink-0 items-center gap-1">$
            <Input name={`price_${l.id}`} defaultValue={dollars(l.price)} inputMode="decimal" aria-label={`${l.pet}: ${l.name}`} className="text-right" />
          </span>
        </label>
      ))}
      {canTip ? (
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="flex-1">{t("Tip")}</span>
          <span className="flex w-32 shrink-0 items-center gap-1">$
            <Input name="tip" defaultValue={dollars(tips)} inputMode="decimal" aria-label={t("Tip")} className="text-right" />
          </span>
        </label>
      ) : (
        <p className="text-xs text-muted">{t("No payment yet: the tip goes in at checkout.")}</p>
      )}
      <div className="flex gap-2">
        <Button type="button" kind="secondary" className="flex-1" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
        <Button type="submit" className="flex-1" disabled={pending}>{pending ? t("Saving…") : t("Save")}</Button>
      </div>
    </ActionForm>
  );
}
