import "server-only";
import { sql } from "../db";

const BOT = /bot|crawl|spider|preview|slurp|facebookexternalhit/i;

/** One more view of a business's booking page today (its time zone); robots and link previews don't count. */
export async function countBookingView(businessId: string, userAgent: string | null) {
  if (!userAgent || BOT.test(userAgent)) return;
  await sql`
    insert into booking_page_views (business_id, day, views)
    select id, (now() at time zone timezone)::date, 1 from businesses where id = ${businessId}
    on conflict (business_id, day) do update set views = booking_page_views.views + 1`;
}
