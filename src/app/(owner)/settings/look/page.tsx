import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { appTheme, type AppTheme } from "@/lib/theme";
import { Page, PageHeader } from "@/components/ui";
import { setThemeAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Look") };
}

/** A small picture of the app in each look: header, a card and a line, in that theme's colors. */
const PREVIEW: Record<AppTheme, { page: string; card: string; line: string; text: string }[]> = {
  light: [{ page: "#f3f5f8", card: "#ffffff", line: "#e1e6ee", text: "#132039" }],
  dark: [{ page: "#0b1220", card: "#141d2f", line: "#26324a", text: "#eef2f8" }],
  auto: [{ page: "#f3f5f8", card: "#ffffff", line: "#e1e6ee", text: "#132039" }, { page: "#0b1220", card: "#141d2f", line: "#26324a", text: "#eef2f8" }],
};

export default async function LookPage() {
  const { t } = await getOwnerI18n();
  await requireStaff();
  const theme = await appTheme();
  const options: { key: AppTheme; title: string; text: string }[] = [
    { key: "light", title: t("Light"), text: t("White screens, easy to read in the sun") },
    { key: "dark", title: t("Dark"), text: t("Dark screens, easier on the eyes at night") },
    { key: "auto", title: t("Automatic"), text: t("Follows your phone: light by day, dark when the phone is dark") },
  ];
  return (
    <>
      <PageHeader title={t("Look")} back="/settings" />
      <Page>
        <p className="text-sm text-muted">{t("Saved on this phone. Each person on the team picks their own.")}</p>
        <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label={t("Look")}>
          {options.map((o) => (
            <form key={o.key} action={setThemeAction.bind(null, o.key)}>
                <button type="submit" role="radio" aria-checked={theme === o.key}
                  className={`card flex w-full flex-col items-stretch gap-2 p-2 text-left ${theme === o.key ? "ring-2 ring-brand" : ""}`}>
                  <span aria-hidden className="flex h-28 overflow-hidden rounded-xl border border-line">
                    {PREVIEW[o.key].map((c, i) => (
                      <span key={i} className="flex flex-1 flex-col" style={{ background: c.page }}>
                        <span className="h-4" style={{ background: "#132039" }} />
                        <span className="m-1.5 flex flex-col gap-1 rounded-md p-1.5" style={{ background: c.card, border: `1px solid ${c.line}` }}>
                          <span className="h-1.5 w-3/4 rounded-full" style={{ background: c.text }} />
                          <span className="h-1.5 w-1/2 rounded-full" style={{ background: c.line }} />
                        </span>
                        <span className="mx-1.5 h-5 rounded-md" style={{ background: "#d4af37" }} />
                      </span>
                    ))}
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 px-1 text-sm font-bold [overflow-wrap:anywhere]">
                    <span aria-hidden className={`flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${theme === o.key ? "border-brand bg-brand" : "border-line"}`}>
                      {theme === o.key && <span className="size-1.5 rounded-full bg-surface" />}
                    </span>
                    {o.title}
                  </span>
                </button>
            </form>
          ))}
        </div>
        <ul className="space-y-1 text-sm text-muted">
          {options.map((o) => <li key={o.key}><strong className="text-ink">{o.title}:</strong> {o.text}</li>)}
        </ul>
      </Page>
    </>
  );
}
