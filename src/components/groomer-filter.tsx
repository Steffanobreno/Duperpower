import { getOwnerI18n } from "@/lib/i18n/server";
import Link from "@/components/app-link";

/** "All · Steffano · Maria" chips, shown only when the business has more than one groomer. */
export async function GroomerFilter({ groomers, current, href, allowAll = true }: {
  groomers: { id: string; name: string; color: string }[];
  current: string | null; // null = all
  href: (groomer: string | null) => string;
  allowAll?: boolean;
}) {
  const { t } = await getOwnerI18n();
  if (groomers.length < 2) return null;
  const chip = (on: boolean) =>
    `flex shrink-0 items-center min-h-11 gap-1.5 rounded-xl border px-3.5 text-sm font-semibold ${on ? "border-brand bg-brand text-white" : "border-control bg-surface"}`;
  return (
    <nav aria-label={t("Groomer")} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {allowAll && <Link href={href(null)} aria-current={current === null ? "true" : undefined} className={chip(current === null)}>{t("All")}</Link>}
      {groomers.map((g) => (
        <Link key={g.id} href={href(g.id)} aria-current={current === g.id ? "true" : undefined} className={chip(current === g.id)}>
          <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />
          {g.name}
        </Link>
      ))}
    </nav>
  );
}
