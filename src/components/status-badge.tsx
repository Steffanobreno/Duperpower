"use client";
import { useT } from "./i18n";
import { STATUS } from "./ui";

const TONE: Record<string, string> = {
  requested: "text-warn", unconfirmed: "text-danger", completed_unpaid: "text-danger", no_show: "text-danger",
  confirmed: "text-success", in_progress: "text-success", completed: "text-success", paid: "text-success", en_route: "text-link",
};

export function StatusBadge({ status, plain = false }: {
  status: string;
  /** Only the colored words, no background (lists separated by lines). */
  plain?: boolean;
}) {
  const { t } = useT();
  const s = STATUS[status] ?? { label: status, className: "bg-soft text-muted" };
  if (plain) return <span className={`shrink-0 text-sm font-semibold ${TONE[status] ?? "text-muted"}`}>{t(s.label)}</span>;
  return <span className={`inline-block shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.className}`}>{t(s.label)}</span>;
}
