"use client";
import { hasBuiltInArtwork } from "@/lib/product";
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { StepCard } from "@/components/client-shell";
import { isBigBreed, pluralBreed } from "@/lib/breeds";
import { BreedField } from "@/components/breed-field";
import { minutesLabel, sizeExamples, sizesFor } from "@/lib/format";
import { inFrame, tellSite } from "@/lib/embed";
import { blobToDataUrl, resizeImage } from "@/lib/resize-image";
import type { DaySlots } from "@/lib/booking";
import {
  ArrowLeft, Camera, Check, Close, Dog, Hourglass, Pencil, Pin, Plus, Search, Sign,
} from "@/components/icons";
import { MonthCalendar } from "./month-calendar";
import { useMoney, useRegion, useT } from "@/components/i18n";
import { AddressAutocomplete } from "@/components/address-autocomplete";
import type { T } from "@/lib/i18n";
import { buttonClass } from "@/components/button-styles";
import { SignaturePad } from "./signature-pad";
import {
  availabilityAction,
  checkZipAction,
  lookupClientAction,
  trackDraftAction,
  requestBookingAction,
  type KnownClient,
  type PetRequest,
} from "./actions";

// The client booking page: one question per screen, like a native app.
// phone → (new: about you) → address → pets → per pet: service, extras → time → review → done.
// Nothing is saved until the last screen; the server checks everything again.

type Service = {
  id: string;
  name: string;
  kind: "service" | "addon";
  category: string | null;
  role?: string | null;
  size_class: string | null;
  description: string | null;
  duration_min: number;
  price_cents: number;
};

type Who = KnownClient | { known: false; mustSign: boolean };
type Pet = {
  key: string;
  petId?: string;
  on: boolean;
  name: string;
  breed: string;
  size: string;
  sizeKnown: boolean; // the size is on file: don't ask again
  mainId: string;
  extraIds: string[];
  matted: boolean | null;
  photo?: string;
  /** The pet's own prices on file (service id → price and time), for clients we know. */
  prices?: Record<string, { price_cents: number; duration_min: number | null }>;
};

/** The service as this pet gets it: its own price and time when it has one. */
const forPet = (pet: Pet, s: Service): Service => {
  const own = pet.prices?.[s.id];
  return own ? { ...s, price_cents: own.price_cents, duration_min: own.duration_min ?? s.duration_min } : s;
};
type Step =
  | { name: "phone" | "about" | "address" | "pets" | "newpet" | "time" | "review" }
  | { name: "service" | "extras"; i: number };

let nextKey = 0;
/** Remembers how far they got, for the "finish booking" message. Best effort: never gets in the way. */
const track = (input: Parameters<typeof trackDraftAction>[0]) => { trackDraftAction(input).catch(() => null); };
const blankPet = (): Pet => ({
  key: `new-${nextKey++}`, on: true, name: "", breed: "", size: "", sizeKnown: false, mainId: "", extraIds: [], matted: null,
});
const digits = (s: string) => s.replace(/\D/g, "");
/** $129 rather than $129.00. */
/** Prices without the cents when there are none ($65, not $65.00). */
function usePrice() {
  const money = useMoney();
  return (cents: number) => money(cents).replace(/[.,]00(?=\D*$)/, "");
}

export function BookingWizard({
  services,
  businessName,
  businessPhone,
  today,
  agreementTitle,
  agreement,
  agreementVersion = null,
  initialPhone = "",
  timezone,
  slug = null,
  preferredDate = null,
  groomers = [],
  breeds = [],
  arrival = { before: 0, after: 0 },
  cancellationHours = 0,
}: {
  /** The arrival window around the start time, in minutes. */
  arrival?: { before: number; after: number };
  /** How long before the visit canceling is free. */
  cancellationHours?: number;
  /** The business's own breeds (Settings → Extra breeds), suggested first. */
  breeds?: string[];
  /** The groomers clients can book online (the first is picked to start with). */
  groomers?: { id: string; name: string; photo?: string | null }[];
  /** The business's booking link (/book/<slug>); null on the plain /book. */
  slug?: string | null;
  initialPhone?: string; // from the "finish booking" link
  /** A day (yyyy-MM-dd) to start on when it is offered, from the report card's link. */
  preferredDate?: string | null;
  timezone: string; // the business's, for showing open times
  services: Service[];
  businessName: string;
  businessPhone: string;
  today: string;
  agreementTitle: string | null;
  agreement: ReactNode | null;
  /** The version of the agreement text shown, so the signature points to what was read. */
  agreementVersion?: number | null;
}) {
  const [history, setHistory] = useState<Step[]>([{ name: "phone" }]);
  const [phone, setPhone] = useState(initialPhone);
  const [who, setWho] = useState<Who | null>(null);
  const [pets, setPets] = useState<Pet[]>([]);
  const [draft, setDraft] = useState<Pet>(blankPet);
  const [useFileAddress, setUseFileAddress] = useState(true);
  const [address, setAddress] = useState({ address: "", unit: "", city: "", zip: "" });
  // The street with the apartment or unit, as saved on the visit and the client.
  const street = address.unit.trim() ? `${address.address.trim()}, ${address.unit.trim()}` : address.address.trim();
  const [contact, setContact] = useState({ firstName: "", lastName: "", email: "", notes: "" });
  const [days, setDays] = useState<DaySlots[]>([]);
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [groomerId, setGroomerId] = useState<string | null>(groomers[0]?.id ?? null);
  const groomer = groomers.find((g) => g.id === groomerId) ?? null;
  const [sheet, setSheet] = useState<"time" | "agreement" | null>(null);
  const [consent, setConsent] = useState(false);
  const [signed, setSigned] = useState<{ name: string; drawing: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phoneWrong, setPhoneWrong] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const { t, locale, serverMessage } = useT();
  const { country } = useRegion();
  const us = country === "US" || country === "CA";
  const phoneOk = (p: string) => digits(p).length >= (us ? 10 : 7);
  const zipOk = (z: string) => (country === "US" ? z.length === 5 : z.trim().length >= 2);
  const price = usePrice();
  const sizeName = (size: string) => t(sizesFor({ metric: false, kg: false, sizeBy: "height" }).find((x) => x.value === size)?.label.split(" (")[0] ?? "");
  /** The time of an open slot in the client's language ("10:00 AM", "上午10:00"). */
  const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", timeZone: timezone });
  const dayOf = (ymd: string, long = false) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString(locale,
    long ? { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" } : { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

  /** When the van arrives: "3:00 – 3:45 PM", or just the time when there is no window. */
  const arrivalOf = (iso: string) => {
    if (!arrival.before && !arrival.after) return timeOf(iso);
    const at = new Date(iso).getTime();
    return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: timezone })
      .formatRange(at - arrival.before * 60_000, at + arrival.after * 60_000);
  };

  const step = history.at(-1)!;
  // A number typed (or filled in by the browser) before this code arrived is only in the field.
  const phoneField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (phoneField.current?.value) setPhone(phoneField.current.value);
  }, []);
  // Inside the website the page around scrolls, not this one: ask it to show each new screen's top.
  const shown = useRef(history);
  useEffect(() => {
    if (shown.current !== history || done) {
      tellSite({ type: "fino:booking-step" });
      // Screen readers and the keyboard start on the new screen's title.
      document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
    }
    shown.current = history;
  }, [history, done]);
  const go = (s: Step) => {
    setError(null);
    setHistory([...history, s]);
    window.scrollTo({ top: 0 });
  };
  const back = () => {
    setError(null);
    setSheet(null);
    setHistory(history.length > 1 ? history.slice(0, -1) : history);
  };

  const byId = new Map(services.map((s) => [s.id, s]));
  const demat = services.find((s) => s.kind === "addon" && (s.role === "demat" || /demat/i.test(s.name)));
  const known = who?.known === true ? who : null;
  const fileAddress = !!known?.hasAddress && useFileAddress;
  const chosen = pets.filter((p) => p.on);
  const serviceIdsOf = (p: Pet) => [p.mainId, ...p.extraIds, ...(p.matted && demat ? [demat.id] : [])].filter(Boolean);
  const requests: PetRequest[] = chosen.map((p) => ({
    petId: p.petId, name: p.name, breed: p.breed, size: p.size, serviceIds: serviceIdsOf(p), photo: p.photo,
  }));
  const lines = chosen.flatMap((p) => serviceIdsOf(p).map((id) => byId.get(id)).filter((s): s is Service => !!s).map((s) => forPet(p, s)));
  const total = lines.reduce((s, x) => s + x.price_cents, 0);
  const minutes = lines.reduce((s, x) => s + x.duration_min, 0);
  const mustSign = !!agreement && !!who?.mustSign;
  const updatePet = (key: string, patch: Partial<Pet>) => setPets(pets.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  /**
   * Runs a step that talks to the server. If the connection drops (or the server fails), it says so
   * and leaves everything as typed: without this, the error takes the whole page down.
   */
  const attempt = (run: () => Promise<void>, onLost?: () => void) =>
    startTransition(async () => {
      try {
        await run();
      } catch (e) {
        console.error("booking step failed", e);
        onLost?.();
        setError(t("The connection dropped. Nothing you typed was lost, so please try again."));
      }
    });

  const lookup = () => {
    if (!phoneOk(phone)) {
      setPhoneWrong(true);
      phoneField.current?.focus();
      return;
    }
    attempt(async () => {
      setError(null);
      const res = await lookupClientAction(phone, slug);
      if (res.error || res.known === undefined) return setError(res.error ? serverMessage(res.error) : t("Something went wrong. Please try again."));
      setWho(res);
      // Remember how far they got, for the "finish booking" message (best effort).
      track({ slug, phone, step: "phone" });
      if (res.known) {
        setPets(res.pets.map((p) => ({
          key: p.id, petId: p.id, on: res.pets.length === 1, name: p.name, breed: p.breed ?? "", size: p.size ?? "",
          sizeKnown: !!p.size, mainId: "", extraIds: [], matted: null, prices: p.prices,
        })));
        setUseFileAddress(res.hasAddress);
        go({ name: "address" });
      } else {
        setPets([]);
        go({ name: "about" });
      }
    });
  };

  const afterAddress = () => {
    track(fileAddress ? { slug, phone, step: "address" }
      : { slug, phone, step: "address", zip: address.zip, addressLine: street, city: address.city });
    if (pets.length === 0) {
      setDraft(blankPet());
      go({ name: "newpet" });
    } else go({ name: "pets" });
  };

  const saveDraft = () => {
    const pet = { ...draft, name: draft.name.trim(), breed: draft.breed.trim(), sizeKnown: true };
    setPets([...pets.filter((p) => p.key !== pet.key), pet]);
    setError(null);
    // Back to the pet list (replacing this screen, so "back" from the list doesn't reopen the form).
    const rest = history.slice(0, -1);
    setHistory(rest.at(-1)?.name === "pets" ? rest : [...rest, { name: "pets" }]);
  };

  /** The open times (for the chosen groomer); `again` when only the groomer changed on the times screen. */
  const findTimes = (gid = groomerId, again = false) =>
    attempt(async () => {
      setError(null);
      track({ slug, 
        phone, step: "times", pets: chosen.map((p) => p.name).join(" & "),
        petDetails: chosen.map((p) => ({
          name: p.name, breed: p.breed, size: p.size,
          service: byId.get(p.mainId)?.name ?? "", addons: p.extraIds.map((id) => byId.get(id)?.name ?? "").filter(Boolean),
        })),
      });
      const res = await availabilityAction({ slug, phone, useFileAddress: fileAddress, zip: address.zip, pets: requests, groomerId: gid });
      if (res.error) {
        if (again) setDays([]);
        return setError(serverMessage(res.error));
      }
      setDays(res.days ?? []);
      // Start on a day we're already nearby, when there is one.
      setDay((res.days?.find((d) => d.date === preferredDate) ?? res.days?.find((d) => d.near) ?? res.days?.[0])?.date ?? null);
      setStart(null);
      if (!again) go({ name: "time" });
      // Lost: the times on the screen are still the previous groomer's (groomerId, as of the tap).
    }, () => setGroomerId(groomerId));

  const submit = () =>
    attempt(async () => {
      setError(null);
      if (!start) return;
      const res = await requestBookingAction({
        slug,
        groomerId,
        phone,
        pets: requests,
        start,
        useFileAddress: fileAddress,
        ...address,
        address: street,
        ...contact,
        smsConsent: consent,
        agreed: !!signed,
        signature: signed?.name ?? "",
        signatureDrawing: signed?.drawing,
        agreementVersion,
      });
      if (res.error) {
        setError(serverMessage(res.error));
        // The owner changed the text with "sign again": load the current text to read and sign.
        if (res.agreementChanged) {
          setSigned(null);
          router.refresh();
        }
      } else {
        setAccepted(!!res.accepted);
        setDone(t("{date} at {time}", { date: dayOf(day ?? "", true), time: timeOf(start) }));
        window.scrollTo({ top: 0 });
      }
    });

  const startOver = () => {
    setHistory([{ name: "phone" }]);
    setDone(null);
    setWho(null);
    setPets([]);
    setStart(null);
    setSigned(null);
    setContact({ ...contact, notes: "" });
  };

  if (done) return <Submitted artwork={hasBuiltInArtwork(businessName)} when={done} arrival={start ? arrivalOf(start) : ""} duration={minutesLabel(minutes)} accepted={accepted} pets={chosen.map((p) => p.name)} businessPhone={businessPhone} onAgain={startOver} />;

  const errorBox = error && (
    <p role="alert" className="mt-4 rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
      {error}
    </p>
  );
  // The screens they go through: new clients also say who they are. All the pets' screens count as
  // one step each (pets, services), so the number doesn't change as pets are added.
  const stages = ["phone", ...(known ? [] : ["about"]), "address", "pets", "service", "time", "review"];
  const stage = stages.indexOf(step.name === "newpet" ? "pets" : step.name === "extras" ? "service" : step.name) + 1;
  const header = (title: string, sub?: ReactNode) => (
    <div className="mb-6">
      {history.length > 1 && (
        <button type="button" onClick={back} aria-label={t("Back")} className="-ml-2 mb-3 flex h-10 w-10 items-center justify-center rounded-full hover:bg-bg">
          <ArrowLeft size={24} />
        </button>
      )}
      <p className="mb-1 text-sm font-semibold text-muted">{t("Step {n} of {total}", { n: stage, total: stages.length })}</p>
      <h1 tabIndex={-1} className="text-[28px] font-extrabold leading-tight tracking-tight outline-none">{title}</h1>
      {sub && <p className="mt-2 text-muted">{sub}</p>}
    </div>
  );

  switch (step.name) {
    case "phone":
      return (
        <StepCard flush>
          {hasBuiltInArtwork(businessName) && (
            <div className="px-4 pt-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- static photo */}
              <img src="/van.webp" alt={t("The Woofers Dog Spa grooming van")} width={900} height={507} className="mx-auto h-[110px] w-auto sm:h-auto sm:w-full sm:max-w-sm" />
            </div>
          )}
          <div className="p-5 pt-2 sm:p-7 sm:pt-2">
          <h1 className="text-[32px] font-extrabold leading-tight tracking-tight">{t("Welcome!")}</h1>
          <p className="mt-1 text-muted">{t("Mobile grooming at your door. We'll bring the spa to you.")}</p>
          <StartingPrices services={services} />
          <label className="mt-5 block">
            <span className="mb-2 block font-bold">{t("Start with your phone number")}</span>
            <input
              ref={phoneField}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              aria-label={t("Mobile phone")}
              placeholder={us ? "(650) 555-0123" : ""}
              value={phone}
              onChange={(e) => { setPhone(e.target.value); if (phoneOk(e.target.value)) setPhoneWrong(false); }}
              onBlur={() => setPhoneWrong(!!phone.trim() && !phoneOk(phone))}
              onKeyDown={(e) => e.key === "Enter" && !pending && lookup()}
              aria-invalid={phoneWrong}
              aria-describedby="phone-help"
              className={`${inputClass} ${phoneWrong ? "border-danger" : ""}`}
            />
          </label>
          <p id="phone-help" role={phoneWrong ? "alert" : undefined} className={`mt-2 text-sm ${phoneWrong ? "font-semibold text-danger" : "text-muted"}`}>
            {phoneWrong ? "⚠ " : ""}{us || !phoneWrong ? (us ? t("Please enter your 10-digit mobile number.") : "") : t("Please check your mobile number.")}
          </p>
          {errorBox}
          <BigButton disabled={pending} onClick={lookup} className="mt-4">
            {pending ? t("One moment…") : t("Next")}
          </BigButton>
          <p className="mt-3 text-sm text-muted">{t("Been here before? We'll find your pets and address, so you don't type them again.")}</p>
          <ZipCheck slug={slug} zipOk={zipOk} onServed={(zip) => setAddress((a) => ({ ...a, zip }))} />
          </div>
        </StepCard>
      );

    case "about":
      return (
        <StepCard>
          {header(t("About you"), t("Welcome! It looks like your first visit with us."))}
          <div className="space-y-5">
            <div>
              <span className={labelClass}>{t("Your name")}</span>
              <div className="grid grid-cols-2 gap-3">
                <input aria-label={t("First name")} placeholder={t("First")} autoComplete="given-name" className={inputClass}
                  value={contact.firstName} onChange={(e) => setContact({ ...contact, firstName: e.target.value })} />
                <input aria-label={t("Last name")} placeholder={t("Last")} autoComplete="family-name" className={inputClass}
                  value={contact.lastName} onChange={(e) => setContact({ ...contact, lastName: e.target.value })} />
              </div>
            </div>
            <label className="block">
              <span className={labelClass}>{t("Email address")}</span>
              <span className="-mt-1 mb-2 block text-sm text-muted">{t("We send your confirmation and reminders here (and a link to finish, if you stop halfway).")}</span>
              <input type="email" aria-label={t("Email")} placeholder="you@example.com" autoComplete="email" className={inputClass}
                value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
            </label>
          </div>
          {errorBox}
          <BigButton
            className="mt-8"
            disabled={!contact.firstName.trim() || !contact.lastName.trim() || !contact.email.trim()}
            onClick={() => {
              if (!/^\S+@\S+\.\S+$/.test(contact.email.trim())) return setError(t("Please check your email address."));
              track({ slug, phone, step: "contact", firstName: contact.firstName, lastName: contact.lastName, email: contact.email });
              go({ name: "address" });
            }}
          >
            {t("Continue")}
          </BigButton>
        </StepCard>
      );

    case "address":
      return (
        <StepCard>
          {header(known ? t("Welcome back, {name}!", { name: known.firstName }) : t("Where should we park the van?"),
            known ? t("Where should we park the van this time?") : t("We groom in our van right outside your door."))}
          {known?.hasAddress && (
            <div className="mb-4 space-y-3" role="radiogroup" aria-label={t("Address")}>
              <ChoiceCard selected={useFileAddress} onClick={() => setUseFileAddress(true)} icon={<Pin />}
                title={t("Same address as last time")} sub={known.city ? t("in {city}", { city: known.city }) : t("the address we have on file")} />
              <ChoiceCard selected={!useFileAddress} onClick={() => setUseFileAddress(false)} icon={<Plus />}
                title={t("Somewhere else")} sub={t("Type the new address")} />
            </div>
          )}
          {!fileAddress && (
            <div className="space-y-4">
              <label className="block">
                <span className={labelClass}>{t("Street address")}</span>
                <AddressAutocomplete aria-label={t("Street address")} autoComplete="street-address" placeholder="123 Main St" className={inputClass}
                  value={address.address} onChange={(v) => setAddress((a) => ({ ...a, address: v }))}
                  onPick={(a) => setAddress((x) => ({ ...x, address: a.street, city: a.city, zip: a.zip.slice(0, 5) }))} />
              </label>
              <label className="block">
                <span className={labelClass}>{t("Apt, suite or unit (optional)")}</span>
                <input aria-label={t("Apt, suite or unit (optional)")} autoComplete="address-line2" placeholder="Apt 4B" className={inputClass}
                  value={address.unit} onChange={(e) => setAddress({ ...address, unit: e.target.value.slice(0, 40) })} />
              </label>
              <div className="grid grid-cols-[1fr_8rem] gap-3">
                <label className="block">
                  <span className={labelClass}>{t("City")}</span>
                  <input aria-label={t("City")} autoComplete="address-level2" placeholder="San Mateo" className={inputClass}
                    value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} />
                </label>
                <label className="block">
                  <span className={labelClass}>{country === "US" ? t("ZIP code") : t("Postal code")}</span>
                  <input aria-label={country === "US" ? t("ZIP code") : t("Postal code")} inputMode={country === "US" ? "numeric" : "text"}
                    maxLength={country === "US" ? 5 : 10} autoComplete="postal-code" placeholder={country === "US" ? "94401" : ""} className={inputClass}
                    value={address.zip} onChange={(e) => setAddress({ ...address, zip: country === "US" ? digits(e.target.value) : e.target.value.toUpperCase().slice(0, 10) })} />
                </label>
              </div>
            </div>
          )}
          {errorBox}
          <BigButton
            className="mt-8"
            disabled={!fileAddress && (!address.address.trim() || !address.city.trim() || !zipOk(address.zip))}
            onClick={afterAddress}
          >
            {t("Continue")}
          </BigButton>
        </StepCard>
      );

    case "pets":
      return (
        <StepCard>
          {header(t("Who are we grooming?"), t("Pick one or more pets."))}
          <div className="space-y-3">
            {pets.map((p) => (
              <div key={p.key} className="relative">
                <ChoiceCard
                  multi
                  selected={p.on}
                  onClick={() => updatePet(p.key, { on: !p.on })}
                  icon={p.photo ? <PetAvatar photo={p.photo} /> : <Dog size={26} />}
                  title={p.name}
                  sub={[p.breed, p.size ? sizeName(p.size) : null].filter(Boolean).join(" · ") || t("Dog")}
                />
                {!p.petId && (
                  <button type="button" className="absolute right-14 top-1/2 -translate-y-1/2 rounded-full p-2 text-muted hover:bg-bg"
                    aria-label={t("Edit {name}", { name: p.name })} onClick={() => { setDraft(p); go({ name: "newpet" }); }}>
                    <Pencil size={18} />
                  </button>
                )}
              </div>
            ))}
            {chosen.length < 4 && (
              <button
                type="button"
                onClick={() => { setDraft(blankPet()); go({ name: "newpet" }); }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line py-4 font-semibold text-brand hover:border-brand"
              >
                <Plus size={18} /> {pets.length ? t("Add another pet") : t("Add a pet")}
              </button>
            )}
          </div>
          {errorBox}
          <BigButton className="mt-8" disabled={chosen.length === 0 || chosen.length > 4} onClick={() => go({ name: "service", i: 0 })}>
            {t("Continue to service")}
          </BigButton>
        </StepCard>
      );

    case "newpet":
      return (
        <StepCard>
          {header(draft.name.trim() ? draft.name : t("Tell us about your pet"))}
          <div className="space-y-6">
            <div>
              <span className={labelClass}>{t("Type")}</span>
              <span className="inline-flex rounded-full bg-brand px-7 py-2.5 font-semibold text-on-brand">{t("Dog")}</span>
            </div>
            <BreedField label={t("Breed")} placeholder={t("Search breed (or Mixed)")} icon={<Search />} own={breeds}
              className="block" labelClassName={labelClass} inputClassName={`${inputClass} pl-12`}
              value={draft.breed} onChange={(breed) => setDraft({ ...draft, breed })} />
            <label className="block">
              <span className={labelClass}>{t("Name")}</span>
              <input aria-label={t("Pet's name")} autoComplete="off" placeholder={t("Your pet's name")} className={inputClass}
                value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <SizePicker breed={draft.breed} value={draft.size} onChange={(size) => setDraft({ ...draft, size, mainId: "" })} />
          </div>
          {errorBox}
          <BigButton className="mt-8" disabled={!draft.name.trim() || !draft.size} onClick={saveDraft}>
            {t("Save {name}", { name: draft.name.trim() || t("pet") })}
          </BigButton>
        </StepCard>
      );

    case "service": {
      const pet = chosen[step.i];
      if (!pet) return null;
      return (
        <StepCard>
          {header(t("Select a service"))}
          <PetTabs pets={chosen} current={step.i} hint={t("Select service")} />
          {!pet.sizeKnown && (
            <div className="mb-6">
              <SizePicker breed={pet.breed} value={pet.size} onChange={(size) => updatePet(pet.key, { size, mainId: "" })} />
            </div>
          )}
          {pet.size ? (
            <ServiceList
              title={t("Services for {name}", { name: pet.name })}
              services={services.filter((s) => s.kind === "service" && (!s.size_class || s.size_class === pet.size)).map((s) => forPet(pet, s))}
              selected={pet.mainId}
              onSelect={(mainId) => updatePet(pet.key, { mainId })}
            />
          ) : (
            <p className="rounded-2xl bg-bg px-4 py-3 text-sm text-muted">{t("Pick {name}'s size to see the prices.", { name: pet.name })}</p>
          )}
          {errorBox}
          <BigButton className="mt-8" disabled={!pet.mainId} onClick={() => go({ name: "extras", i: step.i })}>
            {t("Continue")}
          </BigButton>
        </StepCard>
      );
    }

    case "extras": {
      const pet = chosen[step.i];
      if (!pet) return null;
      const extras = services.filter((s) => s.kind === "addon" && s.id !== demat?.id && (s.price_cents > 0 || s.duration_min > 0)).map((s) => forPet(pet, s));
      const included = services.filter((s) => s.kind === "addon" && s.price_cents === 0 && s.duration_min === 0);
      const isLast = step.i === chosen.length - 1;
      return (
        <StepCard>
          {header(t("Additional pet info"))}
          <PetTabs pets={chosen} current={step.i} hint={t("Add info")} />
          <div className="space-y-7">
            {demat && (
              <div>
                <span className={labelClass}>{t("Does {name} need dematting or a shave-down? ({price})", { name: pet.name, price: price(forPet(pet, demat).price_cents) })}</span>
                <div className="flex gap-3" role="radiogroup" aria-label={t("Dematting")}>
                  {[true, false].map((v) => (
                    <button key={String(v)} type="button" role="radio" aria-checked={pet.matted === v}
                      onClick={() => updatePet(pet.key, { matted: v })}
                      className={`min-w-28 rounded-full border-2 px-6 py-3 font-semibold ${
                        pet.matted === v ? "border-brand bg-brand-soft text-brand-strong" : "border-line"
                      }`}>
                      {v ? t("Yes") : t("No")}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-sm text-muted">{t("Not sure? Pick “No”. We'll check the coat when we arrive.")}</p>
              </div>
            )}
            {extras.length > 0 && (
              <div>
                <span className={labelClass}>{t("Extras (optional)")}</span>
                <div className="space-y-2">
                  {extras.map((a) => {
                    const on = pet.extraIds.includes(a.id);
                    return (
                      <button key={a.id} type="button" role="checkbox" aria-checked={on}
                        onClick={() => updatePet(pet.key, { extraIds: on ? pet.extraIds.filter((x) => x !== a.id) : [...pet.extraIds, a.id] })}
                        className={`flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left ${on ? "border-brand bg-brand-soft" : "border-line"}`}>
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${on ? "border-brand bg-brand text-white" : "border-line"}`}>
                          {on && <Check size={16} strokeWidth={3} />}
                        </span>
                        <span className="flex-1 font-medium">{a.name}</span>
                        <PricePill cents={a.price_cents} />
                      </button>
                    );
                  })}
                </div>
                {included.length > 0 && (
                  <p className="mt-2 text-sm text-muted">{t("Always included: {list}.", { list: included.map((a) => a.name.replace(/\s*\(.*\)$/, "")).join(", ") })}</p>
                )}
              </div>
            )}
            {!pet.petId && <PhotoPicker name={pet.name} photo={pet.photo} onPhoto={(photo) => updatePet(pet.key, { photo })} />}
          </div>
          {errorBox}
          <BigButton
            className="mt-8"
            disabled={pending || (!!demat && pet.matted === null)}
            onClick={() => (isLast ? findTimes() : go({ name: "service", i: step.i + 1 }))}
          >
            {pending ? t("Finding open times…") : t("Confirm info for {name}", { name: pet.name })}
          </BigButton>
        </StepCard>
      );
    }

    case "time": {
      const selected = days.find((d) => d.date === day);
      const hourOf = (iso: string) => Number(new Date(iso).toLocaleString("en-US", { hour: "numeric", hourCycle: "h23", timeZone: timezone }));
      const am = selected?.times.filter((x) => hourOf(x.value) < 12) ?? [];
      const pm = selected?.times.filter((x) => hourOf(x.value) >= 12) ?? [];
      const picked = selected?.times.find((t) => t.value === start);
      return (
        <StepCard>
          {header(t("Select a time"), t("Your visit takes about {duration}. The time is when we arrive.", { duration: minutesLabel(minutes) }))}
          {groomers.length === 1 && groomer && (
            <div className="mb-5 flex items-center gap-3 rounded-2xl border border-line p-3">
              <Initials name={groomer.name} photo={groomer.photo} />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("Your groomer")}</p>
                <p className="text-lg font-bold">{groomer.name}</p>
              </div>
            </div>
          )}
          {groomers.length > 1 && (
            <div className="mb-5" role="radiogroup" aria-label={t("Choose your groomer")}>
              <p className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">{t("Choose your groomer")}</p>
              <div className="flex flex-wrap gap-2">
                {groomers.map((g) => (
                  <button key={g.id} type="button" role="radio" aria-checked={g.id === groomerId} disabled={pending}
                    onClick={() => { if (g.id === groomerId) return; setGroomerId(g.id); setDay(null); setStart(null); findTimes(g.id, true); }}
                    className={`flex items-center gap-2 rounded-full border-2 py-1.5 pl-1.5 pr-4 font-semibold ${g.id === groomerId ? "border-brand bg-brand-soft" : "border-line hover:border-brand"}`}>
                    <Initials name={g.name} photo={g.photo} small />
                    {g.name}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-sm text-muted">{t("The open times below are {name}'s.", { name: groomer?.name ?? "" })}</p>
            </div>
          )}
          {days.some((d) => d.near) && (
            <div className="mb-5 rounded-2xl bg-success-soft p-4">
              <p className="font-bold text-success">{t("We're already in your area on")}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {days.filter((d) => d.near).slice(0, 6).map((d) => (
                  <button key={d.date} type="button" aria-pressed={day === d.date} onClick={() => { setDay(d.date); setStart(null); }}
                    className={`rounded-full border-2 px-3 py-1.5 text-sm font-semibold ${day === d.date ? "border-success bg-success text-white" : "border-success/40 bg-surface"}`}>
                    {dayOf(d.date)}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-sm text-muted">{t("These days are easiest for us, so they fill up first.")}</p>
            </div>
          )}
          <div className="mb-5 rounded-2xl bg-bg px-4 py-3">
            <p className="flex justify-between text-lg font-bold">
              <span>{t("Estimated total")}</span>
              <span>{price(total)}</span>
            </p>
            <p className="text-sm text-muted">{t("The final price can change for matting or behavior.")}</p>
            {mustSign && (
              <p className="mt-2 border-t border-line pt-2 text-sm text-muted">
                {t("We'll ask you to sign our service agreement before you submit.")}{" "}
                {cancellationHours > 0 && t("Cancel at least {n} hours before your visit at no charge.", { n: cancellationHours })}{" "}
                <button type="button" onClick={() => setSheet("agreement")} className="font-semibold text-brand underline">
                  {agreementTitle ?? t("Service agreement")}
                </button>
              </p>
            )}
          </div>
          {sheet === "agreement" && agreement && (
            <Sheet title={agreementTitle ?? t("Service agreement")} onClose={() => setSheet(null)}>{agreement}</Sheet>
          )}
          <MonthCalendar days={days} today={today} selected={day} onSelect={(d) => { setDay(d); setStart(null); }} />
          {selected && (
            <div className="mt-7 space-y-5" role="group" aria-label={t("Open times")}>
              {selected.times.some((t) => t.best) && (
                <p className="text-sm text-muted">{t("Best times: we're right around the corner then.")}</p>
              )}
              {[[t("Morning"), am], [t("Afternoon"), pm]].map(([label, list]) =>
                (list as typeof am).length ? (
                  <div key={label as string}>
                    <p className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">{label as string}</p>
                    <div className="flex flex-wrap gap-2">
                      {(list as typeof am).map((slot) => (
                        <button key={slot.value} type="button" aria-pressed={start === slot.value}
                          onClick={() => { setStart(slot.value); setSheet("time"); }}
                          className={`rounded-full border-2 px-5 py-3 font-semibold ${start === slot.value ? "border-brand bg-brand text-on-brand" : slot.best ? "border-success/60 bg-success-soft hover:border-brand" : "border-line hover:border-brand"}`}>
                          {timeOf(slot.value)}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null,
              )}
            </div>
          )}
          {sheet === "time" && selected && picked && (
            <Sheet title={`${timeOf(picked.value)}, ${dayOf(selected.date, true)}`} sub={inDays(t, today, selected.date)} onClose={() => setSheet(null)}>
              <Summary
                place={fileAddress ? (known?.city ? t("Address on file in {city}", { city: known.city }) : t("Address on file")) : `${street}, ${address.city}, CA ${address.zip}`}
                pets={chosen.map((p) => ({ name: p.name, services: serviceIdsOf(p).map((id) => byId.get(id)?.name ?? "") }))}
                total={total}
              />
              <BigButton className="mt-6" onClick={() => { setSheet(null); track({ slug, phone, step: "review", start: start ?? undefined }); go({ name: "review" }); }}>{t("Continue")}</BigButton>
            </Sheet>
          )}
        </StepCard>
      );
    }

    case "review":
      return (
        <StepCard>
          {header(known ? t("Almost done") : t("Personal info"))}
          <dl className="divide-y divide-line rounded-2xl border border-line">
            <InfoRow label={t("Name")} value={known ? known.firstName : `${contact.firstName} ${contact.lastName}`.trim()} />
            <InfoRow label={t("Phone")} value={phone} />
            {!known && contact.email && <InfoRow label={t("Email")} value={contact.email} />}
            <InfoRow label={t("Address")}
              value={fileAddress ? (known?.city ? t("Address on file in {city}", { city: known.city }) : t("Address on file")) : `${street}, ${address.city}, CA ${address.zip}`} />
            {groomer && <InfoRow label={t("Groomer")} value={groomer.name} />}
            <InfoRow label={t("When")}
              value={day && start ? t("{date} at {time}", { date: dayOf(day, true), time: timeOf(start) }) : ""} />
            {start && <InfoRow label={t("Expected arrival")} value={arrivalOf(start)} />}
            <InfoRow label={t("Estimated grooming time")} value={minutesLabel(minutes)} />
            <div className="px-4 py-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{t("Pets and services")}</dt>
              <dd>
                <ul className="mt-1 space-y-1">
                  {chosen.map((p) => (
                    <li key={p.key}>
                      <span className="font-semibold">{p.name}</span>
                      <span className="text-muted"> · {serviceIdsOf(p).map((id) => byId.get(id)?.name).join(", ")}</span>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
            <p className="flex justify-between rounded-b-2xl bg-bg px-4 py-3 text-lg font-bold">
              <span>{t("Estimated total")}</span>
              <span>{price(total)}</span>
            </p>
          </dl>

          <h2 className="mb-2 mt-8 text-xl font-extrabold">{t("Additional info")}</h2>
          <textarea aria-label={t("Anything we should know? (optional)")} rows={3} className={inputClass}
            placeholder={t("Gate code, parking, nervous with the dryer…")}
            value={contact.notes} onChange={(e) => setContact({ ...contact, notes: e.target.value })} />

          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-bg px-4 py-4">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--color-brand)]" />
            <span>
              <span className="block font-semibold">{t("Text me about my appointments")}</span>
              <span className="block text-sm text-muted">{t("Confirmations and reminders from {business}. Msg & data rates may apply. Tell us anytime to stop.", { business: businessName })}</span>
            </span>
          </label>

          {mustSign && (
            <>
              <h2 className="mb-2 mt-8 text-xl font-extrabold">{t("Agreement")}</h2>
              <button type="button" onClick={() => setSheet("agreement")}
                className="flex w-full items-center gap-4 rounded-2xl border border-line px-4 py-4 text-left hover:border-brand">
                <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-bg">
                  <Sign size={24} />
                  {signed && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-success text-white">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span>
                  <span className="block font-bold">{agreementTitle ?? t("Service agreement")}</span>
                  <span className={`block text-sm font-medium ${signed ? "text-success" : "text-brand"}`}>
                    {signed ? t("Signed by {name}", { name: signed.name }) : t("Read and sign")}
                  </span>
                  {!signed && <span className="block text-xs font-semibold text-danger">{t("Required before you submit")}</span>}
                </span>
              </button>
            </>
          )}
          {errorBox}
          <BigButton className="mt-8" disabled={pending}
            onClick={() => {
              // Not signed yet: say so and open the agreement, instead of a button that does nothing.
              if (mustSign && !signed) {
                setError(t("Please sign the service agreement first."));
                setSheet("agreement");
                return;
              }
              submit();
            }}>
            {pending ? t("Sending…") : t("Submit booking request")}
          </BigButton>
          <p className="mt-3 text-center text-xs text-muted">
            {t("This is a request: we'll confirm it with you.")} {t("The final price can change for matting or behavior.")}
          </p>
          {sheet === "agreement" && agreement && (
            <AgreementSheet agreement={agreement} title={agreementTitle ?? t("Service agreement")}
              onClose={() => setSheet(null)} onSigned={(s) => { setSigned(s); setSheet(null); setError(null); }} />
          )}
        </StepCard>
      );
  }
}

// ——— Pieces ———

const inputClass =
  "block w-full rounded-2xl border border-line bg-surface px-4 py-3.5 text-ink placeholder:text-muted/70 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/10";
const labelClass = "mb-2 block font-semibold";

/**
 * The page's main buttons (Continue, Sign agreement, Submit booking request). A safety net for
 * phones: a short tap that touched down and lifted on the button without moving counts even
 * if the browser drops its click (it can, right after another touch such as a signature). The
 * click, when it does come, cancels the net, so the button never acts twice.
 */
function BigButton({ className = "", onClick, onPointerDown, onPointerUp, ...props }: React.ComponentProps<"button">) {
  const tap = useRef<{ x: number; y: number; at: number } | null>(null);
  const net = useRef<ReturnType<typeof setTimeout> | null>(null);
  return (
    <button
      onPointerDown={(e) => {
        onPointerDown?.(e);
        tap.current = e.pointerType === "touch" ? { x: e.clientX, y: e.clientY, at: Date.now() } : null;
      }}
      onPointerUp={(e) => {
        onPointerUp?.(e);
        const t = tap.current;
        tap.current = null;
        if (!t || !onClick || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10 || Date.now() - t.at > 800) return;
        const button = e.currentTarget;
        net.current = setTimeout(() => {
          net.current = null;
          if (!button.disabled && button.isConnected) button.click();
        }, 400);
      }}
      onClick={(e) => {
        if (net.current) clearTimeout(net.current);
        net.current = null;
        onClick?.(e);
      }}
      type="button"
      className={buttonClass("primary", `w-full py-3.5 text-base ${className}`)}
      {...props}
    />
  );
}

function PricePill({ cents }: { cents: number }) {
  const { t } = useT();
  const price = usePrice();
  const label = cents === 0 ? t("Free") : price(cents);
  return <span className="shrink-0 rounded-full bg-bg px-3 py-1.5 font-bold">{label}</span>;
}

function ChoiceCard({
  selected, onClick, icon, title, sub, multi = false,
}: { selected: boolean; onClick: () => void; icon: ReactNode; title: string; sub?: string; multi?: boolean }) {
  return (
    <button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={selected}
      aria-label={title}
      onClick={onClick}
      className={`flex w-full items-center gap-4 rounded-2xl border-2 px-4 py-4 text-left transition-colors ${
        selected ? "border-brand bg-brand-soft" : "border-line hover:border-brand/50"
      }`}
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface text-ink shadow-sm">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-lg font-bold">{title}</span>
        {sub && <span className="block truncate text-sm text-muted">{sub}</span>}
      </span>
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${selected ? "border-brand bg-brand text-white" : "border-line"}`}>
        {selected && <Check size={16} strokeWidth={3} />}
      </span>
    </button>
  );
}

function PetAvatar({ photo }: { photo: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- local preview of the picked file
  return <img src={photo} alt="" className="h-full w-full object-cover" />;
}

function PetTabs({ pets, current, hint }: { pets: Pet[]; current: number; hint: string }) {
  const { t } = useT();
  return (
    <div className="-mx-1 mb-6 flex gap-3 overflow-x-auto px-1 pb-1">
      {pets.map((p, i) => (
        <div key={p.key}
          className={`flex shrink-0 items-center gap-3 rounded-2xl border-2 py-2.5 pl-2.5 pr-5 ${
            i === current ? "border-brand bg-brand-soft" : "border-line opacity-70"
          }`}>
          <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-surface">
            {p.photo ? <PetAvatar photo={p.photo} /> : <Dog size={24} />}
          </span>
          <span>
            <span className="block font-bold">{p.name}</span>
            <span className={`block text-sm ${i < current ? "text-success" : "text-brand"}`}>{i < current ? t("Done") : hint}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function SizePicker({ breed, value, onChange }: { breed?: string; value: string; onChange: (size: string) => void }) {
  const { t } = useT();
  const region = useRegion();
  // A breed that's almost always big (doodles, retrievers…): Large and X-Large come first, the
  // smaller sizes are still there (minis exist) but below, and the client is told the size is
  // checked at the visit.
  const big = isBigBreed(breed);
  const sizes = sizesFor(region);
  const option = (s: (typeof sizes)[number], small = false) => {
    // "Small (up to 9 kg)" → "Small" and "up to 9 kg", both in the client's language when known.
    const whole = t(s.label);
    const [en, detail] = (whole !== s.label ? whole : s.label).replace(/\)$/, "").split(" (");
    const name = whole !== s.label ? en : t(en);
    return (
      <button key={s.value} type="button" role="radio" aria-checked={value === s.value} aria-label={`${name} (${detail}): ${sizeExamples(s.value, region)}`}
        onClick={() => onChange(s.value)}
        className={`rounded-2xl border-2 text-left ${small ? "px-3 py-2" : "px-3 py-3"} ${value === s.value ? "border-brand bg-brand-soft" : "border-line"}`}>
        <span className={`block font-bold ${small ? "text-sm" : ""}`}>{name}</span>
        <span className={`block text-muted ${small ? "text-xs" : "text-sm"}`}>{detail}</span>
        <span className="mt-1 block text-xs leading-snug text-muted">{sizeExamples(s.value, region)}</span>
      </button>
    );
  };
  return (
    <div>
      <span className="block font-semibold">{t("Size")}</span>
      {region.sizeBy === "weight" ? (
        <span className="mb-3 block text-sm text-muted">{t("By your dog's weight.")}</span>
      ) : (
        <>
          <span className="block text-sm text-muted">{t("Measured along the back, from the neck to the base of the tail.")}</span>
          {!region.metric && (
            // eslint-disable-next-line @next/next/no-img-element -- static chart, in inches
            <img src="/size-chart.jpg" alt={t("Size chart: Small 12 inches or less, Medium 12 to 16, Large 16 to 20, X-Large 20 inches or up")}
              width={900} height={304} className="my-3 w-full" />
          )}
          {region.metric && <span className="mb-3 block" />}
        </>
      )}
      {big ? (
        <div role="radiogroup" aria-label={t("Size")}>
          <p className="mb-2 rounded-2xl bg-brand-soft px-4 py-2 text-sm font-semibold">{t("Most {breeds} are Large or X-Large.", { breeds: pluralBreed(breed!.trim()) })}</p>
          <div className="grid grid-cols-2 gap-2">{sizes.filter((s) => s.value === "large" || s.value === "xlarge").map((s) => option(s))}</div>
          <p className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted">{t("Smaller (mini or toy)")}</p>
          <div className="grid grid-cols-2 gap-2">{sizes.filter((s) => s.value === "small" || s.value === "medium").map((s) => option(s, true))}</div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("Size")}>{sizes.map((s) => option(s))}</div>
      )}
      <p className="mt-2 text-xs text-muted">{t("We check the size at the visit and adjust the price if it's different.")}</p>
    </div>
  );
}

function ServiceList({
  title, services, selected, onSelect,
}: { title: string; services: Service[]; selected: string; onSelect: (id: string) => void }) {
  const { t } = useT();
  const categories = [...new Set(services.map((s) => s.category).filter((c): c is string => !!c))];
  const [category, setCategory] = useState<string | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const shown = services.filter((s) => !category || s.category === category);
  return (
    <div>
      <h2 className="mb-3 text-xl font-extrabold">{title}</h2>
      {categories.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label={t("Category")}>
          {[null, ...categories].map((c) => (
            <button key={c ?? "all"} type="button" role="radio" aria-checked={category === c} onClick={() => setCategory(c)}
              className={`rounded-full border px-4 py-2 text-sm font-semibold ${category === c ? "border-navy bg-navy text-white" : "border-line"}`}>
              {c ?? t("All")}
            </button>
          ))}
        </div>
      )}
      <div className="space-y-3" role="radiogroup" aria-label={t("Service")}>
        {shown.map((s) => (
          <div key={s.id}
            className={`rounded-2xl border-2 transition-colors ${selected === s.id ? "border-brand bg-brand-soft" : "border-line hover:border-brand/50"}`}>
            <button type="button" role="radio" aria-checked={selected === s.id} onClick={() => onSelect(s.id)}
              className="flex w-full items-start gap-3 px-4 pb-2 pt-4 text-left">
              <span className="flex-1">
                <span className="block text-lg font-bold leading-snug">{s.name}</span>
                <span className="block text-sm text-muted">{minutesLabel(s.duration_min)}</span>
              </span>
              <PricePill cents={s.price_cents} />
            </button>
            <div className="px-4 pb-3">
              {s.description && (
                <button type="button" className="text-sm font-semibold text-brand" aria-expanded={details === s.id}
                  onClick={() => setDetails(details === s.id ? null : s.id)}>
                  {details === s.id ? t("Hide details") : t("Show details")}
                </button>
              )}
              {details === s.id && <p className="mt-1 whitespace-pre-line text-sm text-muted">{s.description}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PhotoPicker({ name, photo, onPhoto }: { name: string; photo?: string; onPhoto: (dataUrl: string | undefined) => void }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <span className={labelClass}>{t("Photo of {name} (optional)", { name })}</span>
      <div className="flex items-center gap-4">
        <label className="relative flex h-28 w-28 cursor-pointer items-center justify-center overflow-hidden rounded-2xl bg-bg text-muted hover:bg-brand-soft">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview of the picked file
            <img src={photo} alt={t("Your pet")} className="h-full w-full object-cover" />
          ) : (
            <span className="flex flex-col items-center gap-1 text-xs font-semibold">
              <Camera size={28} />
              {busy ? t("Loading…") : t("Add photo")}
            </span>
          )}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label={t("Photo of {name}", { name })}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setBusy(true);
              try {
                onPhoto(await blobToDataUrl(await resizeImage(file)));
              } catch {
                onPhoto(undefined);
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        {photo && (
          <button type="button" className="text-sm font-semibold text-danger" onClick={() => onPhoto(undefined)}>
            {t("Remove photo")}
          </button>
        )}
      </div>
      <p className="mt-2 text-sm text-muted">{t("Helps us recognize {name} and plan the groom.", { name })}</p>
    </div>
  );
}

/** The part of the page on screen. Inside the website the frame is as tall as the form, so its
    middle or bottom can be far off screen. Null outside a frame: all of it is. */
function useVisiblePart(ref: React.RefObject<HTMLElement | null>) {
  const [part, setPart] = useState<{ top: number; bottom: number; height: number } | null>(null);
  useLayoutEffect(() => {
    if (!inFrame()) return;
    let seen: IntersectionObserver | undefined;
    const measure = () => {
      seen?.disconnect();
      // The browser's own measure of what is on screen, which works across sites.
      let asked = false;
      seen = new IntersectionObserver((entries, self) => {
        const e = entries.at(-1)!;
        const { top, bottom, height } = e.intersectionRect;
        // Too little on screen to use (scrolled to the website's footer): have the website bring
        // the form back, and measure again as it does.
        if (height < 320) {
          if (!asked) tellSite({ type: "fino:booking-step" });
          asked = true;
          return;
        }
        self.disconnect();
        // The website's header (up to 81px) may lie over the top of the frame.
        const clear = top + 81;
        setPart({ top: clear, bottom: e.boundingClientRect.height - bottom, height: bottom - clear });
      }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
      seen.observe(ref.current!);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      seen?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref]);
  return part;
}

function Sheet({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  const { t } = useT();
  const backdrop = useRef<HTMLDivElement>(null);
  const area = useVisiblePart(backdrop);
  // Drawn at the end of the page (a portal), so no header or card can cover its top or bottom.
  return createPortal(
    <div ref={backdrop} className="fixed inset-0 z-[70] flex items-end justify-center bg-navy/50 animate-fade sm:items-center" onClick={onClose}
      style={{ "--sheet-area": area ? `${area.height}px` : "100dvh", ...(area && { paddingTop: area.top, paddingBottom: area.bottom }) } as CSSProperties}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[calc(var(--sheet-area)*0.92)] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl animate-sheet sm:rounded-[28px]"
      >
        <div className="mb-5 flex items-start gap-3">
          <div className="flex-1">
            <h2 id="sheet-title" className="text-xl font-extrabold">{title}</h2>
            {sub && <p className="text-brand">{sub}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="-mr-2 rounded-full p-2 hover:bg-bg">
            <Close size={24} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Summary({ place, pets, total }: { place: string; pets: { name: string; services: string[] }[]; total: number }) {
  const { t } = useT();
  const price = usePrice();
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 rounded-2xl border border-line px-4 py-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-bg"><Pin /></span>
        <span className="font-semibold">{place}</span>
      </div>
      {pets.map((p) => (
        <div key={p.name} className="flex items-center gap-4 rounded-2xl border border-line px-4 py-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-bg"><Dog size={22} /></span>
          <span>
            <span className="block font-bold">{p.name}</span>
            <span className="block text-sm text-muted">{p.services.join(", ")}</span>
          </span>
        </div>
      ))}
      <p className="flex justify-between px-1 text-lg font-bold">
        <span>{t("Estimated total")}</span>
        <span>{price(total)}</span>
      </p>
    </div>
  );
}

/** "Bath from $99" for each kind of service, and every price by dog size on request, straight
    from the services being booked. */
function StartingPrices({ services }: { services: Service[] }) {
  const { t } = useT();
  const price = usePrice();
  const region = useRegion();
  const mains = services.filter((s) => s.kind === "service");
  const kinds = [...new Set(mains.map((s) => s.category).filter((c): c is string => !!c))];
  if (!kinds.length) return null;
  const lowest = (kind: string, size?: string) => {
    const prices = mains.filter((s) => s.category === kind && (!size || !s.size_class || s.size_class === size)).map((s) => s.price_cents);
    return prices.length ? price(Math.min(...prices)) : "–";
  };
  return (
    <div className="mt-3 rounded-2xl bg-brand-soft px-4 py-3 text-sm">
      <p className="font-bold">{kinds.map((k) => t("{service} from {price}", { service: k, price: lowest(k) })).join(" · ")}</p>
      <p>{t("No payment to request a visit.")}</p>
      {mains.some((s) => s.size_class) && (
        <details className="mt-1">
          <summary className="cursor-pointer font-semibold text-brand">{t("See prices by size")}</summary>
          <table className="mt-2 w-full">
            <thead>
              <tr>
                <th scope="col" className="pb-1 text-start">{t("Size")}</th>
                {kinds.map((k) => <th key={k} scope="col" className="pb-1 text-end">{k}</th>)}
              </tr>
            </thead>
            <tbody>
              {sizesFor(region).map((s) => (
                <tr key={s.value} className="border-t border-line">
                  <th scope="row" className="py-1.5 text-start font-medium">{t(s.label.split(" (")[0])} <span className="font-normal text-muted">{s.label.match(/\((.*)\)$/)?.[1]}</span>
                    <span className="block text-xs font-normal text-muted">{sizeExamples(s.value, region)}</span></th>
                  {kinds.map((k) => <td key={k} className="py-1.5 text-end font-bold">{lowest(k, s.value)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}

/** For new clients: whether the groomer comes to their ZIP, before the phone number. */
function ZipCheck({ slug, zipOk, onServed }: { slug: string | null; zipOk: (zip: string) => boolean; onServed: (zip: string) => void }) {
  const { t, serverMessage } = useT();
  const { country } = useRegion();
  const [zip, setZip] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [checking, startChecking] = useTransition();
  const label = country === "US" ? t("ZIP code") : t("Postal code");
  const check = () =>
    startChecking(async () => {
      const res: Awaited<ReturnType<typeof checkZipAction>> = await checkZipAction(zip, slug).catch(() => ({}));
      setResult(res.ok ? { ok: true, text: t("Good news: we serve {zip}.", { zip }) } : { ok: false, text: serverMessage(res.error ?? "Something went wrong. Please try again.") });
      if (res.ok) onServed(zip);
    });
  return (
    <form className="mt-5 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); if (zipOk(zip) && !checking) check(); }}>
      <p className="mb-2 font-bold">{t("New here? Check if we serve your area.")}</p>
      <div className="flex gap-2">
        <input aria-label={label} placeholder={label} inputMode={country === "US" ? "numeric" : "text"} autoComplete="postal-code"
          maxLength={country === "US" ? 5 : 10} className={inputClass} value={zip}
          onChange={(e) => { setZip(country === "US" ? digits(e.target.value) : e.target.value.toUpperCase()); setResult(null); }} />
        <button type="submit" disabled={checking || !zipOk(zip)} className={buttonClass("secondary", "shrink-0 px-5")}>{t("Check")}</button>
      </div>
      <p role="status" className={`text-sm font-semibold ${result ? "mt-2" : ""} ${result?.ok ? "text-success" : "text-danger"}`}>{result?.text}</p>
    </form>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5">{value}</dd>
    </div>
  );
}

function AgreementSheet({
  agreement, title, onClose, onSigned,
}: { agreement: ReactNode; title: string; onClose: () => void; onSigned: (s: { name: string; drawing: string }) => void }) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [drawing, setDrawing] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="max-h-[calc(var(--sheet-area)*0.4)] overflow-y-auto rounded-2xl border border-line bg-bg p-4" tabIndex={0} aria-label={t("Service agreement")}>
        {agreement}
      </div>
      <label className="mt-4 flex items-start gap-3">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--color-brand)]" />
        <span>{t("I have read and agree to the service agreement.")}</span>
      </label>
      <label className="mt-4 block">
        <span className={labelClass}>{t("Your full name")}</span>
        <input aria-label={t("Type your full name to sign")} autoComplete="name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="mt-4">
        <span className={labelClass}>{t("Signature")}</span>
        <SignaturePad onChange={setDrawing} />
      </div>
      <div className="sticky -mx-6 -mb-[max(1.5rem,env(safe-area-inset-bottom))] mt-4 border-t border-line bg-surface px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 [bottom:calc(-1*max(1.5rem,env(safe-area-inset-bottom)))]">
        {/* Keeps its room once everything is done, so the button doesn't jump under the finger. */}
        <p className={`mb-2 text-center text-sm text-muted ${!agreed || name.trim().length < 3 || !drawing ? "" : "invisible"}`}>
          {t("To sign: tick the box, type your full name and draw your signature.")}
        </p>
        <BigButton disabled={!agreed || name.trim().length < 3 || !drawing}
          onClick={() => drawing && onSigned({ name: name.trim(), drawing })}>
          {t("Sign agreement")}
        </BigButton>
      </div>
    </Sheet>
  );
}

function Submitted({ when, arrival, duration, accepted, pets, businessPhone, onAgain, artwork = false }: {
  artwork?: boolean;
  when: string; arrival: string; duration: string; accepted: boolean; pets: string[]; businessPhone: string; onAgain: () => void;
}) {
  const { t } = useT();
  return (
    <StepCard flush>
      {artwork && (
        <div className="px-4 pt-4" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element -- static photo */}
          <img src="/van.webp" alt="" width={900} height={507} className="mx-auto w-full max-w-sm" />
        </div>
      )}
      <div className="p-6 sm:p-8">
        <h1 tabIndex={-1} className="text-[30px] font-extrabold leading-tight tracking-tight outline-none">
          {accepted ? t("You're booked.") : t("Your booking request was sent.")}
        </h1>
        <p className="mt-2 text-muted">
          {pets.join(" & ")}, {when}.
        </p>
        <p className="mt-1 text-sm text-muted">
          {t("Expected arrival")}: {arrival} · {t("Estimated grooming time")}: {duration}
        </p>
        <ol className="mt-6 rounded-2xl border border-line p-5">
          <li className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success text-white"><Check size={16} strokeWidth={3} /></span>
            <span className="font-bold">{accepted ? t("Booked") : t("Request sent")}</span>
          </li>
          <li aria-hidden className="ml-3.5 h-6 border-l-2 border-dashed border-line" />
          <li className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-bg"><Hourglass size={16} /></span>
            {accepted ? (
              <span>
                <span className="block font-bold">{t("See you then!")}</span>
                <span className="block text-sm text-muted">{t("We'll remind you before the visit. Questions? Text us at {phone}.", { phone: businessPhone })}</span>
              </span>
            ) : (
              <span>
                <span className="block font-bold">{t("Waiting for confirmation")}</span>
                <span className="block text-sm text-muted">{t("We'll let you know as soon as it's confirmed. Questions? Text us at {phone}.", { phone: businessPhone })}</span>
              </span>
            )}
          </li>
        </ol>
        <button type="button" onClick={onAgain} className="mt-6 block w-full text-center font-semibold text-brand">
          {t("Book another appointment")}
        </button>
      </div>
    </StepCard>
  );
}

const inDays = (t: T, today: string, ymd: string) => {
  const n = Math.round((Date.parse(`${ymd}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  return n === 0 ? t("today") : n === 1 ? t("tomorrow") : t("in {n} days", { n });
};

/** A groomer's photo in a circle, or their initials ("Steffano" → "S", "Ana Lima" → "AL") without one. */
function Initials({ name, photo, small = false }: { name: string; photo?: string | null; small?: boolean }) {
  if (photo) {
    // The name is written next to it, so the photo needs no text of its own.
    // eslint-disable-next-line @next/next/no-img-element -- small photo from our own route
    return <img src={photo} alt="" width={small ? 32 : 56} height={small ? 32 : 56}
      className={`shrink-0 rounded-full object-cover ${small ? "h-8 w-8" : "h-14 w-14"}`} />;
  }
  const letters = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand ${small ? "h-8 w-8 text-sm" : "h-12 w-12 text-lg"}`}>
      {letters}
    </span>
  );
}
