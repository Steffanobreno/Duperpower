"use server";
import { redirect, RedirectType } from "next/navigation";
import { msg } from "@/lib/i18n";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { isUniqueViolation, sql } from "@/lib/db";
import { normalizePhone, parseMoney, SIZES } from "@/lib/format";
import { sendEmail } from "@/lib/email";
import { sendQueuedEmails } from "@/lib/messaging";
import { saveLogo } from "@/lib/business-logo";
import { currencyOf, isCountry, isCurrency, isZone } from "@/lib/countries";
import { distanceIn, postalOk } from "@/lib/region";

export type FormState = { error?: string; saved?: boolean } | undefined;

export async function saveServiceAction(serviceId: string | null, _: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("settings");
  const name = String(form.get("name") ?? "").trim();
  const kind = form.get("kind") === "addon" ? "addon" : "service";
  const category = String(form.get("category") ?? "").trim() || (kind === "addon" ? "Add-on" : null);
  const size = String(form.get("size_class") ?? "");
  const size_class = SIZES.some((s) => s.value === size) ? size : null;
  const duration = Number(form.get("duration_min"));
  const price = parseMoney(form.get("price"));
  const description = String(form.get("description") ?? "").trim() || null;
  const active = form.get("active") === "on";
  const online = form.get("online_bookable") === "on";
  const rawColor = String(form.get("color") ?? "");
  const color = /^#[0-9a-f]{6}$/i.test(rawColor) ? rawColor : null;
  if (!name) return { error: "Give the service a name." };
  if (!Number.isInteger(duration) || duration < 0 || duration > 600) return { error: "Duration must be 0 to 600 minutes." };
  if (price === null) return { error: "Enter a price, like 129 or 129.00." };

  if (serviceId) {
    await sql`
      update services set name = ${name}, kind = ${kind}, category = ${category}, size_class = ${size_class},
        duration_min = ${duration}, price_cents = ${price}, description = ${description},
        active = ${active}, online_bookable = ${online}, color = ${color}
      where id = ${serviceId} and business_id = ${staff.businessId}`;
  } else {
    await sql`
      insert into services (business_id, name, kind, category, size_class, duration_min, price_cents, description,
                            active, online_bookable, color, sort_order)
      values (${staff.businessId}, ${name}, ${kind}, ${category}, ${size_class}, ${duration}, ${price}, ${description},
              ${active}, ${online}, ${color},
              (select coalesce(max(sort_order), 0) + 1 from services where business_id = ${staff.businessId}))`;
  }
  revalidatePath("/settings/services");
  redirect("/settings/services", RedirectType.replace);
}

export async function moveServiceAction(serviceId: string, direction: "up" | "down") {
  const staff = await requirePermission("settings");
  // Swap sort_order with the neighbor in the same kind and category.
  await sql.begin(async (tx) => {
    const [me] = await tx`select id, kind, category, sort_order from services
                          where id = ${serviceId} and business_id = ${staff.businessId}`;
    if (!me) return;
    const [other] = direction === "up"
      ? await tx`select id, sort_order from services where business_id = ${staff.businessId} and kind = ${me.kind}
                 and category is not distinct from ${me.category} and sort_order < ${me.sort_order}
                 order by sort_order desc limit 1`
      : await tx`select id, sort_order from services where business_id = ${staff.businessId} and kind = ${me.kind}
                 and category is not distinct from ${me.category} and sort_order > ${me.sort_order}
                 order by sort_order limit 1`;
    if (!other) return;
    await tx`update services set sort_order = ${other.sort_order} where id = ${me.id}`;
    await tx`update services set sort_order = ${me.sort_order} where id = ${other.id}`;
  });
  revalidatePath("/settings/services");
}

export async function saveHoursAction(_: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("settings");
  const rows: { weekday: number; start: string; end: string }[] = [];
  for (let d = 0; d < 7; d++) {
    if (form.get(`open:${d}`) !== "on") continue;
    const start = String(form.get(`start:${d}`) ?? "");
    const end = String(form.get(`end:${d}`) ?? "");
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || end <= start)
      return { error: "Each open day needs a start time before its end time." };
    rows.push({ weekday: d, start, end });
  }
  await sql.begin(async (tx) => {
    await tx`delete from working_hours where staff_id = ${staff.staffId}`;
    for (const r of rows) {
      await tx`insert into working_hours (staff_id, weekday, start_time, end_time)
               values (${staff.staffId}, ${r.weekday}, ${r.start}, ${r.end})`;
    }
  });
  revalidatePath("/settings/hours");
  revalidatePath("/calendar");
  return { saved: true };
}

export async function saveBusinessAction(_: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("settings");
  const text = (k: string, max = 200) => String(form.get(k) ?? "").trim().slice(0, max) || null;
  const name = text("name", 80);
  const country = isCountry(form.get("country")) ? String(form.get("country")) : staff.region.country;
  const currency = isCurrency(form.get("currency")) ? String(form.get("currency")) : currencyOf(country);
  // A new country brings its own units (pounds or kilos, inches or cm) unless picked again later.
  const countryChanged = country !== staff.region.country;
  const rawPhone = String(form.get("phone") ?? "").trim();
  const phone = rawPhone ? normalizePhone(rawPhone, country) : null;
  const slug = String(form.get("booking_slug") ?? "").trim().toLowerCase();
  const timezone = String(form.get("timezone") ?? "");
  const zip = text("zip", 10);
  const links = {
    website_url: text("website_url"), facebook_url: text("facebook_url"), instagram_url: text("instagram_url"),
    yelp_url: text("yelp_url"), google_url: text("google_url"),
  };
  if (!name) return { error: "The business needs a name." };
  if (rawPhone && !phone) return { error: country === "US" ? "Enter a 10-digit US phone number." : msg("Check the phone number.") };
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return { error: "The booking link can use letters, numbers and dashes (3 to 40)." };
  if (!isZone(timezone)) return { error: "Pick a time zone." };
  if (zip && !postalOk(zip, country)) return { error: country === "US" ? "The ZIP code has 5 digits." : msg("Check the postal code.") };
  for (const url of Object.values(links)) if (url && !/^https?:\/\/\S+$/.test(url)) return { error: "Links must start with https://" };
  try {
    await sql`
      update businesses set name = ${name}, phone = ${phone}, booking_slug = ${slug}, timezone = ${timezone},
        country = ${country}, currency = ${currency},
        size_by = ${form.get("size_by") === "weight" ? "weight" : "height"},
        weight_unit = ${countryChanged ? null : form.get("weight_unit") === "kg" ? "kg" : form.get("weight_unit") === "lb" ? "lb" : null},
        length_unit = ${countryChanged ? null : form.get("length_unit") === "cm" ? "cm" : form.get("length_unit") === "in" ? "in" : null},
        address_line = ${text("address_line")}, city = ${text("city", 60)}, state = ${text("state", 20)}, zip = ${zip},
        website_url = ${links.website_url}, facebook_url = ${links.facebook_url}, instagram_url = ${links.instagram_url},
        yelp_url = ${links.yelp_url}, google_url = ${links.google_url}
      where id = ${staff.businessId}`;
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "That booking link is taken." };
    throw e;
  }
  revalidatePath("/", "layout");
  return { saved: true };
}

export async function saveLogoAction(form: FormData): Promise<{ error?: string }> {
  const staff = await requirePermission("settings");
  const file = form.get("logo");
  if (!(file instanceof Blob)) return { error: "Pick a picture." };
  const error = await saveLogo(staff.businessId, new Uint8Array(await file.arrayBuffer()));
  if (error) return { error };
  revalidatePath("/", "layout");
  return {};
}

export async function removeLogoAction() {
  const staff = await requirePermission("settings");
  await sql`delete from business_logos where business_id = ${staff.businessId}`;
  revalidatePath("/", "layout");
}

export async function saveBookingSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("settings");
  const num = (k: string) => Number(String(form.get(k) ?? "").trim());
  const rg = staff.region;
  const driveMax = num("max_drive_minutes");
  const radius = distanceIn(num("service_radius_miles"), rg);
  const notice = num("min_notice_hours");
  const ahead = num("booking_days_ahead");
  const cancelHours = num("cancellation_hours");
  const slot = num("slot_minutes");
  const startZip = String(form.get("start_zip") ?? "").trim();
  if (![driveMax, radius, notice, ahead, cancelHours, slot].every(Number.isFinite)) return { error: "Use numbers only." };
  if (!Number.isInteger(driveMax) || driveMax < 10 || driveMax > 90) return { error: "Drive time between clients: 10 to 90 minutes." };
  if (radius < 0.6 || radius > 300) return { error: rg.km ? "Distances must be between 1 and 320 km." : "Distances must be between 1 and 200 miles." };
  if (notice < 0 || notice > 336) return { error: "Notice: 0 to 336 hours." };
  if (ahead < 1 || ahead > 730) return { error: "Clients can book 1 to 730 days ahead (365 = a whole year)." };
  if (cancelHours < 0 || cancelHours > 168) return { error: "Cancellation window: 0 to 168 hours." };
  if (slot < 15 || slot > 240) return { error: "Start times: every 15 to 240 minutes." };
  if (startZip && !postalOk(startZip, rg.country)) return { error: rg.country === "US" ? "The van's ZIP code has 5 digits." : msg("Check the postal code.") };
  await sql`
    update businesses set online_booking_enabled = ${form.get("online_booking_enabled") === "on"},
      buffer_minutes = 0, max_drive_minutes = ${driveMax}, service_radius_miles = ${radius},
      min_notice_hours = ${notice}, booking_days_ahead = ${ahead}, cancellation_hours = ${cancelHours},
      slot_minutes = ${slot}, start_zip = ${startZip || null}
    where id = ${staff.businessId}`;
  revalidatePath("/settings/booking");
  return { saved: true };
}

export async function saveAutoAcceptAction(_: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("settings");
  const value = String(form.get("auto_accept"));
  if (!["none", "returning", "all"].includes(value)) return { error: "Pick one." };
  await sql`update businesses set auto_accept = ${value} where id = ${staff.businessId}`;
  revalidatePath("/settings/booking");
  return { saved: true };
}

export async function saveMessagingSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("settings");
  const text = (k: string) => String(form.get(k) ?? "").trim() || null;
  const email = text("email");
  const review = text("review_url");
  const website = text("website_url");
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { error: "Check the email address." };
  for (const url of [review, website]) if (url && !/^https:\/\/\S+$/.test(url)) return { error: "Links must start with https://" };
  await sql`update businesses set email = ${email}, review_url = ${review}, website_url = ${website} where id = ${staff.businessId}`;
  revalidatePath("/settings/messages");
  return { saved: true };
}

export async function saveTemplateAction(templateId: string, _: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("settings");
  const body = String(form.get("body") ?? "").trim();
  const subject = String(form.get("email_subject") ?? "").trim() || null;
  if (!body) return { error: "The message can't be empty." };
  const days = form.get("offset_days");
  const minutes = form.get("offset_minutes");
  const time = String(form.get("send_at_time") ?? "");
  await sql`
    update message_templates set body = ${body}, email_subject = ${subject}, enabled = ${form.get("enabled") === "on"},
      send_sms = ${form.get("send_sms") === "on"}, send_email = ${form.get("send_email") === "on"},
      offset_days = coalesce(${days === null ? null : Number(days)}::int, offset_days),
      offset_minutes = coalesce(${minutes === null ? null : Number(minutes)}::int, offset_minutes),
      send_at_time = coalesce(${/^\d{2}:\d{2}$/.test(time) ? time : null}::time, send_at_time)
    where id = ${templateId} and business_id = ${staff.businessId}`;
  revalidatePath("/settings/messages");
  return { saved: true };
}

export async function saveDeliveryAction(_: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("settings");
  const before = Number(form.get("arrival_before_min"));
  const after = Number(form.get("arrival_after_min"));
  if (![before, after].every((n) => Number.isInteger(n) && n >= 0 && n <= 240)) return { error: "The arrival window is 0 to 240 minutes each way." };
  await sql`update businesses set arrival_before_min = ${before}, arrival_after_min = ${after},
              receipt_email_enabled = ${form.get("receipt_email_enabled") === "on"}
            where id = ${staff.businessId}`;
  revalidatePath("/settings/messages");
  return { saved: true };
}

export async function newDeviceKeyAction() {
  const staff = await requirePermission("settings");
  await sql`update businesses set device_key = encode(gen_random_bytes(24), 'hex') where id = ${staff.businessId}`;
  revalidatePath("/settings/messages");
}

export async function saveAgreementAction(_: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("settings");
  const title = String(form.get("title") ?? "").trim();
  const body = String(form.get("body") ?? "").replace(/\r\n?/g, "\n").trim(); // the browser sends line breaks as \r\n
  if (!title || body.length < 20) return { error: "The agreement needs a title and its text." };
  const resign = form.get("resign") === "on";
  const required = form.get("required_online") === "on";
  const every = form.get("sign_every_booking") === "on";
  const fee = parseMoney(form.get("no_show_fee"));
  if (fee === null && String(form.get("no_show_fee") ?? "").trim()) return { error: "Please check the no-show fee." };
  await sql.begin(async (tx) => {
    const [current] = await tx<{ id: string; title: string; body: string; no_show_fee_cents: number | null; version: number; resign_from_version: number }[]>`
      select id, title, body, no_show_fee_cents, version, resign_from_version from agreements where business_id = ${staff.businessId} and active
      order by created_at desc limit 1 for update`;
    if (!current) {
      await tx`with a as (insert into agreements (business_id, title, body, no_show_fee_cents, required_online, sign_every_booking, language)
                          values (${staff.businessId}, ${title}, ${body}, ${fee}, ${required}, ${every}, ${staff.lang}) returning id, version, title, body, no_show_fee_cents)
               insert into agreement_versions (agreement_id, version, title, body, no_show_fee_cents)
               select id, version, title, body, no_show_fee_cents from a`;
      return;
    }
    // Every change of the text (the fee is part of it) is a new version, kept for good: each
    // signature keeps pointing to the text signed. "Sign again" makes older signatures stop counting.
    const changed = current.title !== title || current.body.replace(/\r\n?/g, "\n") !== body || current.no_show_fee_cents !== fee;
    const version = changed || resign ? current.version + 1 : current.version;
    if (version !== current.version) {
      await tx`insert into agreement_versions (agreement_id, version, title, body, no_show_fee_cents)
               values (${current.id}, ${version}, ${title}, ${body}, ${fee})`;
    }
    await tx`update agreements set title = ${title}, body = ${body}, no_show_fee_cents = ${fee}, required_online = ${required}, sign_every_booking = ${every},
               version = ${version}, resign_from_version = ${resign ? version : current.resign_from_version}
             where id = ${current.id}`;
  });
  revalidatePath("/settings/agreement");
  return { saved: true };
}

export async function setAutoMessagesAction(on: boolean) {
  const staff = await requirePermission("settings");
  await sql`update businesses set auto_messages_enabled = ${on} where id = ${staff.businessId}`;
  revalidatePath("/settings/messages");
}

/** Sends the emails still waiting (the hourly job sends them too, when it is set up). */
export async function sendWaitingEmailsAction() {
  const staff = await requirePermission("settings");
  await sendQueuedEmails(staff.businessId);
  revalidatePath("/settings/messages");
}

/** Sends a sample email to the owner's own address, to check the Gmail setup. */
export async function sendTestEmailAction(): Promise<FormState & { sentTo?: string }> {
  const staff = await requirePermission("settings");
  const [b] = await sql`select name, email from businesses where id = ${staff.businessId}`;
  const to = b?.email || process.env.GMAIL_USER || process.env.EMAIL_FROM;
  if (!to) return { error: "Add your email above first." };
  const appUrl = (process.env.APP_URL ?? "").replace(/\/$/, "");
  try {
    await sendEmail({
      to,
      subject: `Test email from ${b.name}`,
      text: `This is how your clients see emails from ${b.name}. When it's about an appointment, the button below opens their page to see, confirm or cancel it.\n\nYour booking page: ${appUrl}/book/${staff.bookingSlug}`,
      fromName: b.name,
      businessId: staff.businessId,
    });
  } catch (e) {
    return { error: `The email didn't go out: ${(e as Error).message}. Check the email settings on Netlify (RESEND_API_KEY and EMAIL_FROM, or GMAIL_USER and GMAIL_APP_PASSWORD).` };
  }
  return { saved: true, sentTo: to };
}

/**
 * Puts a test text in the iPhone outbox. Run the Shortcut (or wait for its next run) and
 * the text goes out from the owner's own number: proof the whole chain works.
 */
export async function queueTestTextAction(_: FormState, form: FormData): Promise<FormState> {
  const staff = await requirePermission("settings");
  const phone = normalizePhone(form.get("phone"), staff.region.country);
  if (!phone) return { error: staff.region.country === "US" ? "Enter a 10-digit mobile number." : msg("Check the phone number.") };
  const [b] = await sql`select name from businesses where id = ${staff.businessId}`;
  await sql`
    insert into messages (business_id, direction, channel, to_phone, body, template_trigger, status)
    values (${staff.businessId}, 'out', 'sms', ${phone},
            ${`Test from ${b.name}: if you got this, texts from the app work.`}, 'test', 'queued')`;
  revalidatePath("/settings/messages");
  return { saved: true };
}
