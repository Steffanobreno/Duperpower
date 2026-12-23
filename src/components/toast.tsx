"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useT } from "./i18n";
import { Popup } from "./popup";

/** A confirmation shown as a small window that closes by itself ("Appointment booked."). */
export function Toast({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return open ? <Popup kind="success" onClose={() => setOpen(false)} autoClose={3500}>{children}</Popup> : null;
}

/**
 * The confirmation of a task that ended on Today (?done=<kind>): shows it once and takes the flag
 * off the address (replacing the entry, so Back and a reload don't show it again). Always mounted
 * on Today, so the message stays up after the flag is gone.
 */
export function DoneToast({ kind }: { kind?: string }) {
  const { t } = useT();
  const router = useRouter();
  const [shown, setShown] = useState<string | null>(kind ?? null);
  if (kind && kind !== shown) setShown(kind);
  useEffect(() => {
    if (kind) router.replace("/today");
  }, [kind, router]);
  const text = shown === "booked" ? t("Visit booked")
    : shown === "moved" ? t("Visit moved")
    : shown === "waitlist" ? t("Added to the waitlist")
    : shown === "unpaid" ? t("Visit left unpaid")
    : shown === "blocked" ? t("Time blocked")
    : shown === "saved" ? t("Saved") : null;
  return text ? <Toast>{text}</Toast> : null;
}
