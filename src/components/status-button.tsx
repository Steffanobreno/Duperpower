"use client";
import { useTransition } from "react";
import { setStatusAction } from "@/app/(owner)/appointments/actions";
import { useT } from "./i18n";
import { buttonClass, type ButtonKind } from "./button-styles";

/**
 * Moves a visit to its next step; disabled while it's being saved, so one tap counts once.
 * The new step only shows once the server has saved it.
 */
export function StatusButton({ id, to, label, kind = "primary", className = "" }: {
  id: string; to: string; label: string; kind?: ButtonKind; className?: string;
}) {
  const { t } = useT();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-busy={pending || undefined} className={buttonClass(kind, className)}
      onClick={() => start(() => setStatusAction(id, to))}>
      {pending ? t("Saving…") : label}
    </button>
  );
}
