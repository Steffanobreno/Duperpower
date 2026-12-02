import { msg } from "@/lib/i18n";
import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth";
import { sql } from "@/lib/db";
import { distanceOut } from "@/lib/region";
import { Card, Field, Input, Page, PageHeader } from "@/components/ui";
import { CopyField } from "@/components/copy-field";
import { saveAutoAcceptAction, saveBookingSettingsAction } from "../actions";
import QRCode from "qrcode";
import { logoUrl } from "@/lib/business-logo";
import { QrCard } from "./qr-card";
import { SimpleForm } from "../forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Online booking") };
}

export default async function BookingSettingsPage() {
  const { t } = await getOwnerI18n();
  const staff = await requirePermission("settings");
  const rg = staff.region;
  const [b] = await sql`
    select online_booking_enabled, max_drive_minutes,
           service_radius_miles::float8 as service_radius_miles, min_notice_hours, booking_days_ahead,
           cancellation_hours, start_zip, slot_minutes, auto_accept, name
    from businesses where id = ${staff.businessId}`;
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const bookUrl = `${appUrl}/book/${staff.bookingSlug}`;
  const [svg, logo] = await Promise.all([
    QRCode.toString(bookUrl, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b1f3a", light: "#ffffff" } }),
    logoUrl(staff.businessId),
  ]);
  // Inside a site: the page without its own header and footer (?embed=1), as tall as the screen
  // below the site's menu, scrolling inside. Its sheets (times, agreement) then always open in view,
  // which a frame as tall as the whole page wouldn't do.
  const embed = `<iframe src="${bookUrl}?embed=1" title="Book a visit" style="display:block;width:100%;height:calc(100dvh - 80px);min-height:560px;border:0"></iframe>`;
  return (
    <>
      <PageHeader title={t("Online booking")} back="/settings" />
      <Page>
        <Card className="space-y-3">
          <h2 className="font-bold">{t("Your booking page")}</h2>
          <CopyField label={t("Link for the Book Now button")} value={bookUrl} />
          <CopyField label={t("Or embed it inside a page of your site")} value={embed} />
          <p className="-mt-1 text-xs text-muted">{t("It fills the screen below your site's menu: change 80px to your menu's height. On that page, keep nothing fixed at the bottom of the screen (a call bar, a chat bubble), or it covers the booking.")}</p>
          <CopyField label={t("New client form (pet and contact info, no booking)")} value={`${appUrl}/intake/${staff.bookingSlug}`} />
        </Card>
        <Card className="space-y-3">
          <h2 className="font-bold">{t("QR code")}</h2>
          <p className="text-sm text-muted">{t("Put it on the van, flyers or business cards. Clients scan it to book.")}</p>
          <QrCard svg={svg} name={b.name} logo={logo} url={bookUrl} />
        </Card>
        <Card className="space-y-3">
          <h2 className="font-bold">{t("Automation")}</h2>
          <SimpleForm action={saveAutoAcceptAction}>
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">{t("When a client books online")}</legend>
              {([
                ["none", msg("I accept or decline each request"), msg("The time is held until you answer.")],
                ["returning", msg("Book clients I already know right away"), msg("New clients still wait for you.")],
                ["all", msg("Book everyone right away"), msg("Every online booking goes straight on the calendar.")],
              ] as const).map(([value, title, text]) => (
                <label key={value} className="flex items-start gap-3 rounded-xl border border-line p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                  <input type="radio" name="auto_accept" value={value} defaultChecked={b.auto_accept === value} className="mt-1 h-4 w-4" />
                  <span>
                    <span className="block font-semibold">{t(title)}</span>
                    <span className="block text-sm text-muted">{t(text)}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          </SimpleForm>
        </Card>
        <Card>
          <SimpleForm action={saveBookingSettingsAction}>
            <label className="flex items-center gap-3 font-medium">
              <input type="checkbox" name="online_booking_enabled" defaultChecked={b.online_booking_enabled} className="h-5 w-5" />
              {t("Clients can request appointments online")}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("Maximum drive minutes between clients")} hint={t("An estimate without traffic, from the distance between ZIP codes.")}>
                <Input name="max_drive_minutes" type="number" inputMode="numeric" min={10} max={90} step={5} defaultValue={b.max_drive_minutes} />
              </Field>
              <Field label={rg.country === "US" ? t("Van's home ZIP") : t("Van's home postal code")} hint={t("Private. Used to check the service area.")}>
                <Input name="start_zip" inputMode={rg.country === "US" ? "numeric" : "text"} maxLength={10} defaultValue={b.start_zip ?? ""} />
              </Field>
              <Field label={rg.km ? t("Service area (km from home)") : t("Service area (miles from home)")}>
                <Input name="service_radius_miles" inputMode="decimal" defaultValue={distanceOut(b.service_radius_miles, rg)} />
              </Field>
              <Field label={t("Start times every (min)")} hint={t("120 = 7, 9, 11… After a visit ends, times restart from there.")}>
                <Input name="slot_minutes" inputMode="numeric" defaultValue={b.slot_minutes} />
              </Field>
              <Field label={t("Minimum notice (hours)")}>
                <Input name="min_notice_hours" inputMode="numeric" defaultValue={b.min_notice_hours} />
              </Field>
              <Field label={t("Book up to (days ahead)")} hint={t("365 = the whole year ahead.")}>
                <Input name="booking_days_ahead" inputMode="numeric" defaultValue={b.booking_days_ahead} />
              </Field>
              <Field label={t("Clients can cancel up to (hours before)")}>
                <Input name="cancellation_hours" inputMode="numeric" defaultValue={b.cancellation_hours} />
              </Field>
            </div>
          </SimpleForm>
        </Card>
        <p className="text-center text-xs text-muted">
          {t("Requests show up in Today and in Requests. They hold the time until you accept or decline. Bookings made right away show up on the calendar, and you get a notification.")}
        </p>
      </Page>
    </>
  );
}
