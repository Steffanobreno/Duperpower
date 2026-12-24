import { getOwnerI18n } from "@/lib/i18n/server";

// Today's own shape while it loads (from a tab, or another day): the bar, the day, the week and
// the stops, so the screen comes in where the eye already is instead of after a generic one.
export default async function Loading() {
  const { t } = await getOwnerI18n();
  return (
    <div aria-busy="true" aria-label={t("Loading")}>
      <div className="sticky top-0 z-10 h-[60px] bg-navy" />
      <div className="mx-auto max-w-3xl animate-pulse space-y-4 px-4 py-4">
        <div className="mx-auto h-6 w-48 rounded bg-line" />
        <div className="grid grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="flex flex-col items-center gap-1 py-1">
              <div className="h-3 w-3 rounded bg-line" />
              <div className="h-9 w-9 rounded-full bg-line" />
              <div className="h-1.5" />
            </div>
          ))}
        </div>
        <div className="h-4 w-40 rounded bg-line" />
        <div className="h-56 rounded-2xl bg-line/60" />
        <div className="h-40 rounded-2xl bg-line/60" />
      </div>
    </div>
  );
}
