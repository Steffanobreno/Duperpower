import { getOwnerI18n } from "@/lib/i18n/server";

// Today's own shape while it loads (from a tab, or another day): the map with its buttons, the next
// stop and the list, so the screen comes in where the eye already is instead of after a generic one.
export default async function Loading() {
  const { t } = await getOwnerI18n();
  return (
    <div aria-busy="true" aria-label={t("Loading")} className="animate-pulse">
      <div className="h-[clamp(15rem,36dvh,22rem)] bg-line" />
      <div className="relative mx-auto -mt-[18px] max-w-3xl space-y-4 rounded-t-[18px] bg-surface px-5 pt-5">
        <div className="flex justify-between">
          <div className="h-9 w-28 rounded bg-line" />
          <div className="h-6 w-32 rounded bg-line" />
        </div>
        <div className="h-4 w-56 rounded bg-line" />
        <div className="h-14 rounded-xl bg-line" />
        <div className="h-11 rounded-xl bg-line/60" />
        {[0, 1, 2].map((i) => <div key={i} className="h-20 border-t border-line pt-3"><div className="h-4 w-40 rounded bg-line" /></div>)}
      </div>
    </div>
  );
}
