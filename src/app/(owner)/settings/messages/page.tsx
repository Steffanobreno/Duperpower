import { msg } from "@/lib/i18n";
import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { requirePermission } from "@/lib/auth";
import { sql } from "@/lib/db";
import { emailConfigured, emailSender } from "@/lib/email";
import { TestEmailButton } from "./test-email";
import { TestTextForm } from "./test-text";
import { phoneLabel } from "@/lib/format";
import { Button, Card, Field, Input, Notice, Page, PageHeader, Textarea } from "@/components/ui";
import { CopyField } from "@/components/copy-field";
import { newDeviceKeyAction, saveDeliveryAction, sendWaitingEmailsAction, saveMessagingSettingsAction, saveTemplateAction, setAutoMessagesAction } from "../actions";
import { SimpleForm } from "../forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Texts and email") };
}

const TEMPLATE_INFO: Record<string, { title: string; when: string }> = {
  booked: { title: msg("Booking confirmation"), when: msg("When you book a visit or accept a request") },
  request_received: { title: msg("Request received"), when: msg("When a client sends a request online") },
  request_declined: { title: msg("Request declined"), when: msg("When you decline an online request") },
  reminder: { title: msg("1st reminder"), when: msg("Days before the visit, at a set time") },
  reminder_2: { title: msg("2nd reminder"), when: msg("Another reminder closer to the visit (ex. the day before)") },
  confirmed: { title: msg("Confirmed"), when: msg("When the client taps Confirm on their link") },
  cancelled: { title: msg("Cancelled"), when: msg("When the visit is cancelled") },
  on_my_way: { title: msg("On my way"), when: msg("You send it with the button on the appointment") },
  gap_offer: { title: msg("Gap offer"), when: msg("You send it from Fill the gap, to invite a client to a free time") },
  rebook: { title: msg("Time to rebook"), when: msg("When the pet's grooming frequency has passed, at a set time") },
  review_request: { title: msg("Review request"), when: msg("Minutes after checkout (needs the review link)") },
  report_card: { title: msg("Report card"), when: msg("After checkout, when the visit has a photo, note or tag") },
  vaccine_due: { title: msg("Vaccine expiring"), when: msg("Days before a pet's vaccine expires, at a set time") },
  abandoned_booking: { title: msg("Didn't finish booking"), when: msg("A while after someone stops halfway on the booking page (8am–8pm)") },
};
const ORDER = Object.keys(TEMPLATE_INFO);
// Sent by hand from the groomer's phone: no channels or email subject.
const MANUAL = new Set(["on_my_way", "gap_offer"]);
// Sent by email only (the groomer sends it from the phone otherwise): no SMS box.
const NO_SMS = new Set(["report_card"]);

export default async function MessagesSettingsPage() {
  const { t: tr, locale } = await getOwnerI18n();
  const staff = await requirePermission("settings");
  const [[b], [[waiting], [lastPickup]], templates] = await Promise.all([
   sql`select email, phone, review_url, website_url, device_key, auto_messages_enabled,
                                arrival_before_min, arrival_after_min, receipt_email_enabled from businesses where id = ${staff.businessId}`,
   Promise.all([
    sql<{ n: number }[]>`select count(*)::int as n from messages where business_id = ${staff.businessId} and channel = 'sms' and status = 'queued'`,
    sql<{ at: Date | null }[]>`select max(sent_at) as at from messages where business_id = ${staff.businessId} and channel = 'sms' and status = 'handed_off'`,
   ]),
   sql<
    { id: string; trigger: string; body: string; email_subject: string | null; enabled: boolean;
      offset_days: number | null; offset_minutes: number | null; send_at_time: string | null; send_sms: boolean; send_email: boolean }[]
  >`
    select id, trigger, body, email_subject, enabled, offset_days, offset_minutes, to_char(send_at_time, 'HH24:MI') as send_at_time,
           send_sms, send_email
    from message_templates where business_id = ${staff.businessId}`,
  ]);
  // The last emails, so the owner sees what went out and, for one that didn't, why.
  const recent = await sql<{ id: string; to_email: string | null; subject: string | null; status: string; error: string | null; at: Date }[]>`
    select id, to_email, subject, status, error, coalesce(sent_at, created_at) as at from messages
    where business_id = ${staff.businessId} and channel = 'email' and direction = 'out'
    order by created_at desc limit 10`;
  const emailState = (m: { status: string; error: string | null }) =>
    m.status === "sent" || m.status === "delivered" ? { label: tr("Sent"), kind: "text-success" }
      : m.status === "queued" || m.status === "handed_off" ? { label: tr("Waiting"), kind: "text-warn" }
      : m.status === "failed" ? { label: tr("Didn't go out: {reason}", { reason: m.error ?? "?" }), kind: "text-danger" }
      : { label: tr("Not sent: {reason}", { reason: m.error ?? m.status }), kind: "text-muted" };
  templates.sort((x, y) => ORDER.indexOf(x.trigger) - ORDER.indexOf(y.trigger));
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const outbox = `${appUrl}/api/device/outbox?key=${b.device_key}`;

  return (
    <>
      <PageHeader title={tr("Texts and email")} back="/settings" />
      <Page>
        <Card className="space-y-3">
          <h2 className="font-bold">{tr("Automatic messages")}</h2>
          {b.auto_messages_enabled ? (
            <Notice kind="success">{tr("On. Confirmations, reminders and rebook messages go out by themselves.")}</Notice>
          ) : (
            <Notice kind="warn">
              {tr("Off for visits you book in the app or imported: your old app still sends those, so clients don't get doubles. Turn this on the day you stop using the old app. Visits booked on your online booking page always get their messages (the old app doesn't know them).")}
            </Notice>
          )}
          <form action={setAutoMessagesAction.bind(null, !b.auto_messages_enabled)}>
            <Button type="submit" kind={b.auto_messages_enabled ? "secondary" : "primary"} className="w-full">
              {b.auto_messages_enabled ? tr("Turn automatic messages off") : tr("Turn automatic messages on")}
            </Button>
          </form>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-bold">{tr("Texts from your iPhone")}</h2>
          <p className="text-sm text-muted">
            {tr("Texts go out from your own number through a Shortcuts automation. The setup steps are in the guide.")}
          </p>
          <CopyField label={tr("Link for the Shortcut")} value={outbox} />
          <p className="text-sm">
            {waiting.n > 1 ? tr("{n} texts waiting for the iPhone.", { n: waiting.n }) : waiting.n === 1 ? tr("1 text waiting for the iPhone.") : tr("No texts waiting.")}
            {lastPickup.at && ` ${tr("Last pickup by the iPhone: {when}.", { when: lastPickup.at.toLocaleString(locale, { timeZone: staff.timezone, dateStyle: "medium", timeStyle: "short" }) })}`}
          </p>
          <TestTextForm defaultPhone={phoneLabel(b.phone)} />
          <form action={newDeviceKeyAction}>
            <Button type="submit" kind="ghost" className="w-full">
              {tr("Make a new link (the Shortcut and calendar links change)")}
            </Button>
          </form>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-bold">{tr("Email")}</h2>
          {emailConfigured() ? (
            <>
              <Notice kind="success">
                {tr("Email is on. Messages go out from {emailSender}", { emailSender: emailSender() })}
                {process.env.RESEND_API_KEY ? tr(" (through Resend)") : tr(" (through Gmail)")}.
              </Notice>
              <TestEmailButton />
            </>
          ) : (
            <Notice kind="warn">{tr("Email is off. Add the Resend key (or the Gmail address and app password) to the server settings.")}</Notice>
          )}
          <SimpleForm action={saveMessagingSettingsAction}>
            <Field label={tr("Your email for new requests and cancellations")}>
              <Input name="email" type="email" defaultValue={b.email ?? ""} />
            </Field>
            <Field label={tr("Google review link")}>
              <Input name="review_url" defaultValue={b.review_url ?? ""} placeholder="https://g.page/r/…/review" />
            </Field>
            <Field label={tr("Website (where your Book Now button is)")}>
              <Input name="website_url" defaultValue={b.website_url ?? ""} placeholder="https://woofersdogspa.com" />
            </Field>
          </SimpleForm>
        </Card>

        <Card>
          <section className="space-y-3" aria-labelledby="recent-emails">
            <h2 id="recent-emails" className="font-bold">{tr("Recent emails")}</h2>
            {recent.length === 0 ? <p className="text-sm text-muted">{tr("No emails yet.")}</p> : (
              <ul className="divide-y divide-line text-sm">
                {recent.map((m) => {
                  const st = emailState(m);
                  return (
                    <li key={m.id} className="py-2">
                      <div className="flex justify-between gap-2">
                        <span className="min-w-0 truncate font-semibold">{m.subject ?? "—"}</span>
                        <span className="shrink-0 text-xs text-muted">{m.at.toLocaleString(locale, { timeZone: staff.timezone, dateStyle: "short", timeStyle: "short" })}</span>
                      </div>
                      <div className="truncate text-xs text-muted">{m.to_email}</div>
                      <div className={`break-words text-xs font-semibold ${st.kind}`}>{st.label}</div>
                    </li>
                  );
                })}
              </ul>
            )}
            {recent.some((m) => m.status === "queued") && (
              <form action={sendWaitingEmailsAction}>
                <Button type="submit" kind="secondary" className="w-full">{tr("Send waiting emails now")}</Button>
              </form>
            )}
          </section>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-bold">{tr("Arrival window and receipts")}</h2>
          <SimpleForm action={saveDeliveryAction}>
            <p className="text-sm text-muted">
              {tr("A mobile groomer can't promise the minute. With 0 before and 45 after, a 10:00 AM visit reads “10:00 AM – 10:45 AM” in texts and emails.")}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label={tr("Minutes before")}>
                <Input name="arrival_before_min" type="number" min={0} max={240} step={5} defaultValue={b.arrival_before_min} />
              </Field>
              <Field label={tr("Minutes after")}>
                <Input name="arrival_after_min" type="number" min={0} max={240} step={5} defaultValue={b.arrival_after_min} />
              </Field>
            </div>
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" name="receipt_email_enabled" defaultChecked={b.receipt_email_enabled} className="h-4 w-4" />
              {tr("Email the receipt when an order is paid in full")}
            </label>
          </SimpleForm>
        </Card>

        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-bold">{tr("Message texts")}</h2>
            <Link href="/settings/messages/preview" className="text-sm font-semibold text-brand">{tr("Preview emails")}</Link>
          </div>
          <p className="px-1 text-xs text-muted">
            {tr("You can use")}{" "} {tr("{client}")}, {tr("{pet}")}, {tr("{date}")}, {tr("{time}")}, {tr("{link}")} {" "}{tr("(confirm or cancel page),")}{" "} {tr("{booking_url}")},{" "}
            {tr("{business}")}, {tr("{business_phone}")}, {tr("{days}")}, {tr("{review_url}")}{tr(", in the vaccine message")}{" "} {tr("{vaccine}")} {" "}{tr("and")}{" "} {tr("{expires}")}{tr(", in the gap offer")}{" "} {tr("{day}")}{tr(", and in On my way")}{" "} {tr("{eta}")} {" "}{tr("(the arrival time worked out from where your phone is; without it, the time is added at the end).")}
          </p>
          {templates.map((t) => {
            const info = TEMPLATE_INFO[t.trigger] ?? { title: t.trigger, when: "" };
            return (
              <details key={t.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
                <summary className="cursor-pointer">
                  <span className="font-semibold">{tr(info.title)}</span>
                  {t.enabled ? (
                    !MANUAL.has(t.trigger) && (
                      <span className="ml-2 inline-flex gap-1 align-middle">
                        {t.send_sms && !NO_SMS.has(t.trigger) && <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">SMS</span>}
                        {t.send_email && <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">{tr("Email")}</span>}
                      </span>
                    )
                  ) : (
                    <span className="ml-2 rounded-full bg-soft px-2 py-0.5 text-[11px] font-semibold text-muted">{tr("Off")}</span>
                  )}
                  <span className="block text-xs text-muted">{tr(info.when)}</span>
                </summary>
                <div className="mt-3">
                  <SimpleForm action={saveTemplateAction.bind(null, t.id)}>
                    <label className="flex items-center gap-3 text-sm">
                      <input type="checkbox" name="enabled" defaultChecked={t.enabled} className="h-4 w-4" />
                      {tr("Send this message")}
                    </label>
                    {!MANUAL.has(t.trigger) && (
                      <div className="flex gap-4 text-sm">
                        {!NO_SMS.has(t.trigger) && (
                          <label className="flex items-center gap-2">
                            <input type="checkbox" name="send_sms" defaultChecked={t.send_sms} className="h-4 w-4" /> {" "}{tr("Text (SMS)")}
                          </label>
                        )}
                        <label className="flex items-center gap-2">
                          <input type="checkbox" name="send_email" defaultChecked={t.send_email} className="h-4 w-4" /> {" "}{tr("Email")}
                        </label>
                      </div>
                    )}
                    {t.trigger === "vaccine_due" && (
                      <Field label={tr("Days before it expires")}>
                        <Input name="offset_days" type="number" min={1} max={90} defaultValue={t.offset_days ?? 30} />
                      </Field>
                    )}
                    {(t.trigger === "reminder" || t.trigger === "reminder_2") && (
                      <Field label={tr("Days before the visit")}>
                        <Input name="offset_days" type="number" min={0} max={14} defaultValue={t.offset_days ?? 2} />
                      </Field>
                    )}
                    {(t.trigger === "reminder" || t.trigger === "reminder_2" || t.trigger === "rebook" || t.trigger === "vaccine_due") && (
                      <Field label={tr("Send at")}>
                        <Input name="send_at_time" type="time" defaultValue={t.send_at_time ?? "10:00"} />
                      </Field>
                    )}
                    {t.trigger === "abandoned_booking" && (
                      <Field label={tr("Minutes after they stop")}>
                        <Input name="offset_minutes" type="number" min={30} max={1440} defaultValue={t.offset_minutes ?? 120} />
                      </Field>
                    )}
                    {t.trigger === "review_request" && (
                      <Field label={tr("Minutes after checkout")}>
                        <Input name="offset_minutes" type="number" min={0} max={1440} defaultValue={t.offset_minutes ?? 30} />
                      </Field>
                    )}
                    <Field label={tr("Text")}>
                      <Textarea name="body" rows={4} defaultValue={t.body} />
                    </Field>
                    {!MANUAL.has(t.trigger) && (
                      <Field label={tr("Email subject")}>
                        <Input name="email_subject" defaultValue={t.email_subject ?? ""} />
                      </Field>
                    )}
                  </SimpleForm>
                </div>
              </details>
            );
          })}
        </section>
      </Page>
    </>
  );
}
