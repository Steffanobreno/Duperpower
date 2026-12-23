import { isUuid, isYmd } from "./format";

/**
 * The day, time and groomer picked for a new appointment, as a query string ("date=…&time=…"), to
 * keep them while the client and the pet are added on the way. Only valid values; "" when there's none.
 */
export function bookingSlot(from: Record<string, unknown> | URLSearchParams): string {
  const get = (k: string) => (from instanceof URLSearchParams ? from.get(k) : from[k]);
  const [date, time, groomer] = [get("date"), get("time"), get("groomer")];
  const q = new URLSearchParams();
  if (isYmd(date)) q.set("date", date);
  if (typeof time === "string" && /^\d{2}:\d{2}$/.test(time)) q.set("time", time);
  if (typeof groomer === "string" && isUuid(groomer)) q.set("groomer", groomer);
  return q.toString();
}
