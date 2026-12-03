"use client";
import { msg } from "@/lib/i18n";
import { useT } from "@/components/i18n";
import { FormPopup } from "@/components/popup";
import { DateField, MonthPicker } from "@/components/date-field";
import Link from "@/components/app-link";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Button, Card, Field, Notice, Select } from "@/components/ui";
import { MAX_VISITS, repeatDates, ruleLabel, type RepeatRule } from "@/lib/repeat";
import type { RepeatState } from "../../repeat-actions";

// Repeat type (day / week / month), every N, and when it ends (after N times or on a date),
// with the dates listed live below. Saving books them.

// Start times to pick from, every 15 minutes, 6 AM to 8 PM.
const TIMES = Array.from({ length: 57 }, (_, i) => `${String(6 + Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);
const label12 = (t: string) => {
  const h = Number(t.slice(0, 2));
  return `${h % 12 || 12}:${t.slice(3)} ${h < 12 ? "AM" : "PM"}`;
};
const fmt = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });

export function RepeatForm({ appointmentId, clientId, first, time, clock, nextClock, initial, repeating, save, stop }: {
  appointmentId: string;
  clientId: string;
  first: string; // this visit's date
  time: string; // "10:00 AM"
  clock: string; // the same, "10:00"
  nextClock?: string | null; // the time the later visits of this repeat are at, when it already repeats
  initial: RepeatRule;
  repeating: boolean;
  save: (state: RepeatState, form: FormData) => Promise<RepeatState>;
  stop: (state: RepeatState) => Promise<RepeatState>;
}) {
  const { t: tr } = useT();
  const router = useRouter();
  const [state, saveAction, saving] = useActionState(save, undefined);
  const [stopState, stopAction, stopping] = useActionState(stop, undefined);
  // Every N days/weeks/months, or days picked one by one on the calendar.
  const [mode, setMode] = useState<"rule" | "dates">(initial.freq === "dates" ? "dates" : "rule");
  const [picked, setPicked] = useState<string[]>(initial.dates ?? []);
  // A start time for each picked day (the visit's own time unless changed).
  const [times, setTimes] = useState<Record<string, string>>(initial.times ?? {});
  const timeOf = (d: string) => times[d] ?? clock;
  const [freq, setFreq] = useState<"day" | "week" | "month">(initial.freq === "dates" ? "week" : initial.freq);
  const [every, setEvery] = useState(initial.every);
  const [ends, setEnds] = useState<"count" | "date">(initial.until ? "date" : "count");
  const [count, setCount] = useState(initial.count ?? 10);
  const [until, setUntil] = useState(initial.until ?? "");
  // Every few weeks: the time of the next visits (this visit keeps its own).
  const [ruleClock, setRuleClock] = useState(nextClock ?? clock);
  const rule: RepeatRule = mode === "dates"
    ? { freq: "dates", every: 1, count: null, until: null, dates: picked, times }
    : { freq, every, count: ends === "count" ? count : null, until: ends === "date" ? until || null : null };
  const dates = mode === "rule" && ends === "date" && !until ? [first] : repeatDates(first, rule);
  const toggle = (d: string) => setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort()));
  const result = state?.done ?? stopState?.done;

  // Saved: the task is finished, so home with a toast (replacing the form). Removing the repeat, or a save that skipped days, keeps its result.
  // Visits that could not be booked (the time was taken) keep the result screen: the owner needs to see which.
  const saved = !!state?.done && state.done.skipped.length === 0;
  useEffect(() => {
    if (saved) router.replace("/today?done=saved");
  }, [saved, router]);

  if (saved) return null;
  if (result) {
    return (
      <div className="space-y-4">
        <Notice kind="success">
          {result.stopped ? tr("This visit no longer repeats. The later ones were removed.")
            : (result.created === 1 ? tr("Booked 1 more visit: {rule}.", { rule: ruleLabel(first, rule, tr).toLowerCase() }) : tr("Booked {n} more visits: {rule}.", { n: result.created, rule: ruleLabel(first, rule, tr).toLowerCase() }))}
        </Notice>
        {result.skipped.length > 0 && (
          <Card className="space-y-2">
            <h2 className="font-bold">{tr("Not booked: that time is taken")}</h2>
            <ul className="divide-y divide-line">
              {result.skipped.map((s) => (
                <li key={s.date} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span><span className="font-semibold">{fmt(s.date)}</span> <span className="text-muted">· {s.reason}</span></span>
                  <Link href={`/appointments/new?client=${clientId}&date=${s.date}`} className="shrink-0 font-semibold text-brand">{tr("Book")}</Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {/* Replace: the repeat form leaves the history (Back from the visit never reopens it). */}
        <Link href={`/appointments/${appointmentId}`} replace className="block rounded-xl bg-brand py-3.5 text-center font-semibold text-on-brand">{tr("Done")}</Link>
        <Link href="/today" replace className="block text-center text-sm font-semibold text-brand">{tr("Back to Today")}</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ActionForm action={saveAction} className="space-y-4">
        <FormPopup state={state} />
        <input type="hidden" name="mode" value={mode} />
        <nav aria-label={tr("How it repeats")} className="grid grid-cols-2 gap-1 rounded-2xl bg-surface p-1 shadow-[var(--shadow-card)]">
          {([["rule", msg("Every few weeks")], ["dates", msg("Pick dates")]] as const).map(([m, label]) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
              className={`min-h-11 rounded-xl py-2 text-sm font-semibold ${mode === m ? "bg-navy text-white" : "text-muted"}`}>
              {tr(label)}
            </button>
          ))}
        </nav>
        {mode === "dates" ? (
          <Card className="space-y-3">
            <input type="hidden" name="dates" value={picked.map((d) => `${d}@${timeOf(d)}`).join(",")} />
            <p className="text-sm text-muted">{tr("Tap each day to book (tap again to remove). Swipe for other months. Same pets and services; {time} unless you change a day's time below.", { time: time })}</p>
            <MonthPicker value={first} start={first} min={first} onPick={(d) => d !== first && toggle(d)} marked={picked} />
            {picked.length > 0 && (
              <ul className="divide-y divide-line rounded-xl border border-line" aria-label={tr("Chosen days")}>
                {picked.map((d) => (
                  <li key={d} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 font-semibold">{fmt(d)}</span>
                    <select aria-label={tr("Time on {date}", { date: fmt(d) })} value={timeOf(d)} onChange={(e) => setTimes({ ...times, [d]: e.target.value })}
                      className="rounded-lg border border-line bg-surface px-2 py-1.5 font-semibold">
                      {TIMES.includes(timeOf(d)) ? null : <option value={timeOf(d)}>{label12(timeOf(d))}</option>}
                      {TIMES.map((t) => <option key={t} value={t}>{label12(t)}</option>)}
                    </select>
                    <button type="button" onClick={() => toggle(d)} aria-label={tr("Remove {date}", { date: fmt(d) })}
                      className="rounded-full px-2 py-1 text-lg leading-none text-danger">✕</button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : (<>
        <Card className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={tr("Repeat every")}>
              <Select name="every" value={every} onChange={(e) => setEvery(Number(e.target.value))}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </Field>
            <Field label={"\u00a0"}>
              <Select name="freq" aria-label={tr("Repeat type")} value={freq} onChange={(e) => setFreq(e.target.value as "day" | "week" | "month")}>
                <option value="day">{every === 1 ? tr("day") : tr("days")}</option>
                <option value="week">{every === 1 ? tr("week") : tr("weeks")}</option>
                <option value="month">{every === 1 ? tr("month") : tr("months")}</option>
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2" aria-label={tr("Quick picks")}>
            {([[1, "week", msg("Every week")], [2, "week", msg("Every 2 weeks")], [3, "week", msg("Every 3 weeks")], [4, "week", msg("Every 4 weeks")], [1, "month", msg("Every month")]] as const).map(([n, f, label]) => (
              <button key={label} type="button" onClick={() => { setEvery(n); setFreq(f); }}
                className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${every === n && freq === f ? "border-brand bg-brand text-white" : "border-line"}`}>
                {tr(label)}
              </button>
            ))}
          </div>
          <Field label={tr("Time for the next visits")}>
            <Select name="time" value={ruleClock} onChange={(e) => setRuleClock(e.target.value)}>
              {TIMES.includes(ruleClock) ? null : <option value={ruleClock}>{label12(ruleClock)}</option>}
              {TIMES.map((t) => <option key={t} value={t}>{label12(t)}</option>)}
            </Select>
          </Field>
          <p className="text-sm text-muted">{tr("Starts with this visit, {fmt} at {time}. Same pets and services.", { fmt: fmt(first), time: time })}</p>
        </Card>
        <Card className="space-y-3">
          <Field label={tr("Ends")}>
            <Select name="ends" value={ends} onChange={(e) => setEnds(e.target.value as "count" | "date")}>
              <option value="count">{tr("After a number of visits")}</option>
              <option value="date">{tr("On a date")}</option>
            </Select>
          </Field>
          {ends === "count" ? (
            <div className="flex items-center justify-center gap-4">
              <button type="button" aria-label={tr("Fewer")} onClick={() => setCount(Math.max(2, count - 1))} className="h-10 w-10 rounded-full border border-line text-xl">−</button>
              <label className="text-center">
                <span className="text-sm text-muted">{tr("After")}</span>{" "}
                <input name="count" inputMode="numeric" value={count} aria-label={tr("Number of visits")}
                  onChange={(e) => setCount(Math.min(MAX_VISITS, Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0)))}
                  className="w-16 border-b-2 border-brand bg-transparent text-center text-xl font-bold outline-none" />{" "}
                <span className="text-sm text-muted">{tr("times")}</span>
              </label>
              <button type="button" aria-label={tr("More")} onClick={() => setCount(Math.min(MAX_VISITS, count + 1))} className="h-10 w-10 rounded-full border border-line text-xl">+</button>
            </div>
          ) : (
            <Field label={tr("Last day")}>
              <DateField name="until" min={first} value={until} onChange={setUntil} required />
            </Field>
          )}
        </Card>
        </>)}

        <Card className="space-y-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-bold">{tr("{n} visit", { n: dates.length })}{dates.length === 1 ? "" : "s"}</h2>
            <span className="text-sm text-muted">{ruleLabel(first, rule, tr)}</span>
          </div>
          <ol className="max-h-72 divide-y divide-line overflow-y-auto text-sm">
            {dates.map((d, i) => (
              <li key={d} className="flex justify-between py-1.5">
                <span>{i + 1}. {fmt(d)}</span>
                <span className="text-muted">{i === 0 ? tr("this visit") : mode === "dates" ? label12(timeOf(d)) : label12(ruleClock)}</span>
              </li>
            ))}
          </ol>
        </Card>
        {repeating && (
          <Notice kind="warn">{tr("Saving replaces the later visits of this repeat that the client hasn't confirmed yet. Confirmed, checked-in and paid visits stay.")}</Notice>
        )}
        <Button type="submit" disabled={saving || dates.length < 2} className="w-full py-3.5 text-base">
          {saving ? tr("Booking…") : tr("Save and book {max} more", { max: Math.max(dates.length - 1, 0) })}
        </Button>
      </ActionForm>
      {repeating && (
        <form action={stopAction}>
          <button type="submit" disabled={stopping}
            className="w-full rounded-xl border border-line bg-surface py-3 font-semibold text-danger hover:bg-danger-soft">
            {stopping ? tr("Removing…") : tr("Stop repeating (remove the later visits)")}
          </button>
        </form>
      )}
    </div>
  );
}
