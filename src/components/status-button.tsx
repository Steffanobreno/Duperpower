"use client";
import { useTransition } from "react";
import { setStatusAction } from "@/app/(owner)/appointments/actions";
import { buttonClass, type ButtonKind } from "./button-styles";

/** Moves a visit to its next step; disabled while it's being saved, so one tap counts once. */
export function StatusButton({ id, to, label, kind = "primary", className = "" }: {
  id: string; to: string; label: string; kind?: ButtonKind; className?: string;
}) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-busy={pending || undefined} className={buttonClass(kind, className)}
      onClick={() => start(() => setStatusAction(id, to))}>
      {label}
    </button>
  );
}
