"use client";
import { useT } from "@/components/i18n";
import { FormPopup } from "@/components/popup";
import { DateField } from "@/components/date-field";
import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { Button, Field, Input } from "@/components/ui";
import type { FormState } from "../../../appointments/actions";

/** The date and time of the request, ready to change before accepting it. */
export function AcceptForm({ action, date, time }: {
  action: (state: FormState, form: FormData) => Promise<FormState>; date: string; time: string;
}) {
  const { t } = useT();
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <ActionForm action={formAction} className="space-y-3">
      <FormPopup state={state} override="override" overrideLabel={t("Accept anyway")} />
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Date")}>
          <DateField name="date" defaultValue={date} required />
        </Field>
        <Field label={t("Time")}>
          <Input type="time" name="time" defaultValue={time} step={900} required />
        </Field>
      </div>
      <p className="text-sm text-muted">{t("Agreed on another time with the client? Change it here. They get one confirmation, with this date and time.")}</p>
      <Button type="submit" disabled={pending} className="w-full py-3.5 text-base">{pending ? t("Saving…") : t("Accept")}</Button>
    </ActionForm>
  );
}
