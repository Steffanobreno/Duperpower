import { msg } from "./i18n";

type Visit = { status: string; upcoming: boolean; paid: boolean };

/** The ways a client's appointments can be listed, as the numbers on their profile count them. */
export const CLIENT_SHOWS = [
  { key: "all", label: msg("All"), test: (a: Visit) => !["cancelled", "declined"].includes(a.status) },
  { key: "upcoming", label: msg("Upcoming"), test: (a: Visit) => a.upcoming },
  { key: "past", label: msg("History"), test: (a: Visit) => !a.upcoming },
  { key: "completed", label: msg("Finished"), test: (a: Visit) => a.status === "completed" },
  { key: "unpaid", label: msg("Unpaid"), test: (a: Visit) => a.status === "completed" && !a.paid },
  { key: "cancelled", label: msg("Cancelled"), test: (a: Visit) => a.status === "cancelled" },
  { key: "no_show", label: msg("No-show"), test: (a: Visit) => a.status === "no_show" },
] as const;

export type ClientShow = (typeof CLIENT_SHOWS)[number]["key"];

export const clientShow = (v: unknown) => CLIENT_SHOWS.find((s) => s.key === v) ?? CLIENT_SHOWS[0];

/** How many of the visits each list holds. */
export const countFor = (visits: Visit[], key: ClientShow) => visits.filter(clientShow(key).test).length;
