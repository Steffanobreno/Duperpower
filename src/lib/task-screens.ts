// Screens that are a step of a task (a form, a picker on the way to one). When a task finishes, the
// app leaves these behind: Back never returns to a form already submitted. See NavDepth in
// components/back-button.tsx.

const STEP_PATHS = [
  /^\/clients\/new$/,
  /^\/clients\/[^/]+\/edit$/,
  /^\/clients\/[^/]+\/pets\/[^/]+$/, // new pet and edit pet
  /^\/appointments\/new$/,
  /^\/appointments\/[^/]+\/(services|repeat)$/,
  /^\/calendar\/block(\/[^/]+)?$/,
  /^\/waitlist\/new$/,
  /^\/receipts\/new$/,
  /^\/settings\/(services|areas|team)\/[^/]+$/, // new or edit one service, area, groomer
  /^\/marketing\/new$/,
  /^\/welcome$/,
];

/** True for a screen (path and query) that is a step of a task. */
export function isTaskStep(screen: string): boolean {
  const u = new URL(screen, "http://x");
  const q = u.searchParams;
  if (STEP_PATHS.some((re) => re.test(u.pathname))) {
    // The groomer's clock and the roles are pages of their own, not a form to leave behind.
    return !/^\/settings\/team\/(clock|roles)$/.test(u.pathname);
  }
  // The reschedule planner and the move confirmation live in the visit's own page.
  if (/^\/appointments\/[^/]+$/.test(u.pathname)) return q.has("rs") || q.has("rsm") || q.has("move");
  // The route's new order, before it is saved.
  if (u.pathname === "/today") return q.has("optimize");
  // Picking a time on the calendar to book or move a visit.
  if (u.pathname === "/calendar") return q.has("pick");
  // The campaign editor's later steps (recipients, send).
  if (/^\/marketing\/[^/]+$/.test(u.pathname)) return q.has("step");
  return false;
}

/** The path of a screen (without its query). */
export function pathOf(screen: string): string {
  return new URL(screen, "http://x").pathname;
}

/**
 * Where a finished task leaves the history: `urls` are the screens of the history entries up to the
 * current one (`idx`, which now shows `result`). The steps of the task just before it are left
 * behind, back to the screen the task started from. Returns the entry that will show the result:
 * that screen when it is the result's own screen (Edit client → the client it was opened from),
 * else the task's first step (the screen it started from stays behind the result). `idx` when
 * nothing is left behind.
 */
export function taskEnd(urls: readonly (string | null | undefined)[], idx: number, result: string): number {
  const path = pathOf(result);
  let k = idx - 1;
  while (k >= 0 && urls[k] && isTaskStep(urls[k]!)) k--;
  if (k >= 0 && urls[k] && pathOf(urls[k]!) === path) return k;
  return k + 1;
}
