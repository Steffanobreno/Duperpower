import { Chat } from "@/components/icons";
import { msg } from "@/lib/i18n";
import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { requirePermission } from "@/lib/auth";
import { sql } from "@/lib/db";
import { campaignResults, emailsLeftToday, lastSentByTemplate, monthResults, READY_AUDIENCES, readyAudienceCounts } from "@/lib/data/marketing";
import { dayLabel, money, timeLabel, todayYmd } from "@/lib/format";
import { MARKETING_TEMPLATES, nextDate, suggestions } from "@/lib/marketing-templates";
import { ButtonLink, Card, Empty, Page, PageHeader } from "@/components/ui";
import { MailingAddressForm } from "./mailing-address-form";
import { createCampaignAction, createForAudienceAction, setMarketingReminderAction } from "./actions";
import { buttonClass } from "@/components/button-styles";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Marketing") };
}

const STATUS: Record<string, { label: string; className: string }> = {
  draft: { label: msg("Draft"), className: "bg-soft text-muted" },
  scheduled: { label: msg("Scheduled"), className: "bg-brand-soft text-brand-strong" },
  sending: { label: msg("Sending"), className: "bg-warn-soft text-warn" },
  sent: { label: msg("Sent"), className: "bg-success-soft text-success" },
};

export default async function MarketingPage() {
  const { t, locale } = await getOwnerI18n();
  const staff = await requirePermission("marketing");
  const tz = staff.timezone;
  const today = todayYmd(tz);
  const [[b], campaigns, left, lastSent, counts, month, autos] = await Promise.all([
    sql<{ mailing_address: string | null; marketing_reminder: boolean }[]>`
      select mailing_address, marketing_reminder from businesses where id = ${staff.businessId}`,
    sql<{ id: string; name: string; subject: string; banner: string | null; status: string; scheduled_at: Date | null;
          started_at: Date | null; created_at: Date; sent: number; total: number }[]>`
      select c.id, c.name, c.subject, c.banner, c.status, c.scheduled_at, c.started_at, c.created_at,
        (select count(*) from campaign_recipients r where r.campaign_id = c.id and r.status = 'sent')::int as sent,
        (select count(*) from campaign_recipients r where r.campaign_id = c.id)::int as total
      from campaigns c where c.business_id = ${staff.businessId} order by coalesce(c.started_at, c.scheduled_at, c.created_at) desc limit 100`,
    emailsLeftToday(staff.businessId),
    lastSentByTemplate(staff.businessId, tz),
    readyAudienceCounts(staff.businessId),
    monthResults(staff.businessId, tz),
    sql<{ trigger: string; enabled: boolean }[]>`select trigger, enabled from message_templates
      where business_id = ${staff.businessId} and trigger in ('rebook', 'abandoned_booking', 'review_request')`,
  ]);
  const results = await campaignResults(campaigns.map((c) => c.id));
  const [pick] = suggestions(today, lastSent);
  const days = (d: string) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", month: "short", day: "numeric" });
  // The strip: the seasons coming up first, then the any-time ones.
  const strip = [
    ...MARKETING_TEMPLATES.filter((x) => x.kind === "season").map((x) => ({ x, next: nextDate(x, today) }))
      .sort((a, c) => (a.next! < c.next! ? -1 : 1)).slice(0, 4),
    ...MARKETING_TEMPLATES.filter((x) => x.kind === "anytime" && x.key !== "blank").map((x) => ({ x, next: null as string | null })),
  ].filter(({ x }) => x.key !== pick?.key).slice(0, 10);
  const monthName = new Date(`${today}T12:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", month: "long" });
  const AUTO = [
    { trigger: "rebook", label: msg("Time to rebook"), hint: msg("When the pet is due for grooming") },
    { trigger: "abandoned_booking", label: msg("Didn't finish booking"), hint: msg("Someone stopped halfway on your booking page") },
    { trigger: "review_request", label: msg("Review request"), hint: msg("Right after the visit") },
  ];
  const TONE: Record<string, string> = {
    lapsed: "bg-danger-soft text-danger", due: "bg-warn-soft text-warn", new: "bg-brand-soft text-brand-strong",
    loyal: "bg-success-soft text-success", all: "bg-gold-light text-navy",
  };

  return (
    <>
      <PageHeader title={t("Marketing")} action={<ButtonLink href="/marketing/new">{t("New email")}</ButtonLink>} />
      <Page>
        {!b.mailing_address && (
          <Card className="space-y-2">
            <h2 className="font-bold">{t("Your mailing address")}</h2>
            <p className="text-sm text-muted">
              {t("US law (CAN-SPAM) asks marketing emails to show a postal address: your street address or a PO box. It goes in small print at the bottom.")}
            </p>
            <MailingAddressForm value="" />
          </Card>
        )}

        {/* What emails brought in this month. */}
        <section aria-label={t("Results")} className="rounded-3xl bg-gradient-to-br from-gold-light to-gold p-5 text-navy shadow-sm">
          <p className="text-sm font-bold">{t("Brought in this {month}", { month: monthName })}</p>
          <p className="mt-1 text-[2.4rem] font-extrabold leading-tight tracking-tight tabular-nums">{money(month.revenue)}</p>
          <p className="text-xs text-navy/70">{t("Visits booked within 30 days of getting an email")}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              [String(month.sent), t("Emails sent")],
              [String(month.booked), t("Booked after")],
              [month.sent ? `${Math.round((month.booked / month.sent) * 100)}%` : "—", t("Booking rate")],
            ].map(([v, l]) => (
              <span key={l} className="rounded-2xl bg-white/45 px-2 py-2">
                <span className="block text-lg font-extrabold tabular-nums">{v}</span>
                <span className="block text-[11px] font-semibold text-navy/70">{l}</span>
              </span>
            ))}
          </div>
        </section>

        {pick && (
          <form action={createCampaignAction.bind(null, pick.key)} className="card overflow-hidden p-0">
            {pick.banner && (
              // eslint-disable-next-line @next/next/no-img-element -- small static picture
              <img src={pick.banner} alt="" className="aspect-[5/2] w-full object-cover" />
            )}
            <div className="flex items-center gap-3 p-4">
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold uppercase tracking-wide text-warn">{t("Suggested this month")}</span>
                <span className="block truncate text-lg font-bold">{pick.name}</span>
                <span className="block truncate text-sm text-muted">{pick.subject}</span>
              </span>
              <button type="submit" className={buttonClass("primary")}>{t("Start")}</button>
            </div>
          </form>
        )}

        {/* Who to write to, one tap away. */}
        <section aria-label={t("Ready audiences")} className="card p-4">
          <h2 className="font-bold">{t("Ready audiences")}</h2>
          <p className="text-sm text-muted">{t("Tap Start: the email opens with these clients and a template that fits them.")}</p>
          <ul className="mt-2 divide-y divide-line">
            {READY_AUDIENCES.map((a) => (
              <li key={a.key} data-audience={a.key} data-count={counts[a.key]} className="flex items-center gap-3 py-3">
                <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl text-base font-extrabold tabular-nums ${TONE[a.key]}`}>
                  {counts[a.key]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t(a.label)}</span>
                  <span className="block text-xs text-muted">{t(a.hint)}</span>
                </span>
                <form action={createForAudienceAction.bind(null, a.key)}>
                  <button type="submit" disabled={!counts[a.key]} aria-label={`${t("Start")}: ${t(a.label)}`}
                    className="rounded-full bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-30">{t("Start")}</button>
                </form>
              </li>
            ))}
          </ul>
        </section>

        {/* Templates, the next holidays first. */}
        <section aria-label={t("Templates")} className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-bold">{t("Templates")}</h2>
            <Link href="/marketing/new" className="text-sm font-semibold text-brand">{t("See all")} ›</Link>
          </div>
          <ul className="flex snap-x gap-3 overflow-x-auto pb-1">
            {strip.map(({ x, next }) => (
              <li key={x.key} className="w-40 shrink-0 snap-start">
                <form action={createCampaignAction.bind(null, x.key)}>
                  <button type="submit" className="card block w-full overflow-hidden p-0 text-left">
                    {x.banner && (
                      // eslint-disable-next-line @next/next/no-img-element -- small static picture
                      <img src={x.banner} alt="" className="aspect-[4/3] w-full object-cover" />
                    )}
                    <span className="block px-3 py-2">
                      <span className="block truncate text-sm font-bold">{x.name}</span>
                      <span className={`block text-xs ${next && days(next) <= 21 ? "font-semibold text-brand" : "text-muted"}`}>
                        {next ? (days(next) === 0 ? t("Today") : fmtDay(next)) : t("Any time")}
                      </span>
                    </span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>

        {/* The emails sent and what each one brought in. */}
        <section aria-label={t("Your emails")} className="space-y-2">
          <h2 className="px-1 font-bold">{t("Your emails")}</h2>
          {campaigns.length === 0 ? (
            <Empty title={t("No email campaigns yet")}>
              {t("Send a holiday hello, or a \"we miss you\" to clients who haven't booked in a while.")}
              <div className="mt-3"><ButtonLink href="/marketing/new">{t("Create your first email")}</ButtonLink></div>
            </Empty>
          ) : (
            <ul className="space-y-3">
              {campaigns.map((c) => {
                const s = STATUS[c.status];
                const r = results.get(c.id) ?? { booked: 0, revenue: 0 };
                const done = c.total ? Math.round((c.sent / c.total) * 100) : 0;
                return (
                  <li key={c.id}>
                    <Link href={`/marketing/${c.id}`} className="card block overflow-hidden p-0 hover:shadow-md">
                      <span className="flex gap-3 p-3">
                        {c.banner ? (
                          // eslint-disable-next-line @next/next/no-img-element -- small static picture
                          <img src={c.banner} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
                        ) : (
                          <span className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-soft text-muted"><Chat size={24} /></span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-2">
                            <span className="truncate font-bold">{c.name}</span>
                            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.className}`}>{t(s.label)}</span>
                          </span>
                          <span className="block truncate text-sm text-muted">{c.subject || t("No subject yet")}</span>
                          <span className="block text-xs text-muted">
                            {c.status === "scheduled" && c.scheduled_at ? t("Goes out {day} at {time}", { day: dayLabel(c.scheduled_at, tz), time: timeLabel(c.scheduled_at, tz) })
                              : c.status === "draft" ? t("Created {day}", { day: dayLabel(c.created_at, tz) })
                                : c.started_at ? dayLabel(c.started_at, tz) : ""}
                          </span>
                        </span>
                      </span>
                      {(c.status === "sent" || c.status === "sending") && (
                        <span className="grid grid-cols-3 gap-2 border-t border-line px-3 py-2 text-center">
                          <span>
                            <span className="block text-sm font-bold tabular-nums">{t("{sent}/{total} sent", { sent: c.sent, total: c.total })}</span>
                            <span aria-hidden className="mx-auto mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-line">
                              <span className="block h-full rounded-full bg-navy" style={{ width: `${done}%` }} />
                            </span>
                          </span>
                          <span className="block text-sm font-bold tabular-nums">{t("{n} booked", { n: r.booked })}</span>
                          <span className="block text-sm font-bold tabular-nums text-success">{money(r.revenue)}</span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* The emails and texts that go out by themselves. */}
        <section aria-label={t("Automatic messages")} className="card p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">{t("Automatic messages")}</h2>
            <Link href="/settings/messages" className="text-sm font-semibold text-brand">{t("Edit")} ›</Link>
          </div>
          <ul className="mt-1 divide-y divide-line">
            {AUTO.map((a) => {
              const on = autos.find((x) => x.trigger === a.trigger)?.enabled ?? false;
              return (
                <li key={a.trigger} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{t(a.label)}</span>
                    <span className="block text-xs text-muted">{t(a.hint)}</span>
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${on ? "bg-success-soft text-success" : "bg-soft text-muted"}`}>{on ? t("On") : t("Off")}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <p className="text-center text-xs text-muted">
          {t("Emails go out from your business email. Gmail sends about 450 a day, so bigger lists finish the next day.")}
          {left < 450 && t(" {left} left today.", { left })}
        </p>
        <form action={setMarketingReminderAction.bind(null, !b.marketing_reminder)} className="card flex items-center justify-between gap-3 px-4 py-3">
          <span>
            <span className="block font-semibold">{t("Monthly reminder")}</span>
            <span className="block text-sm text-muted">{t("On the 1st, a notification with this month's suggested email")}</span>
          </span>
          <button type="submit" role="switch" data-compact aria-checked={b.marketing_reminder} aria-label={t("Monthly reminder")}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${b.marketing_reminder ? "bg-success" : "bg-line"}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${b.marketing_reminder ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </form>
        {b.mailing_address && (
          <details className="card px-4 py-3 text-sm">
            <summary className="cursor-pointer font-semibold">{t("Mailing address in the emails")}</summary>
            <div className="mt-2"><MailingAddressForm value={b.mailing_address} /></div>
          </details>
        )}
      </Page>
    </>
  );
}
