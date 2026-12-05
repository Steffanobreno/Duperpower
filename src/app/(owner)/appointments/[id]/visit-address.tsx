"use client";
import { useState } from "react";
import { useRegion, useT } from "@/components/i18n";
import { AddressAutocomplete } from "@/components/address-autocomplete";
import { Button, Field, Input } from "@/components/ui";

/**
 * Change where this one visit happens (the client moved, or it's at someone else's house).
 * Closed until tapped. Picking a suggestion fills the whole address and the ZIP.
 */
export function VisitAddress({ action, address, zip }: { action: (form: FormData) => Promise<void>; address: string | null; zip: string | null }) {
  const { t } = useT();
  const { country } = useRegion();
  const us = country === "US";
  const [a, setA] = useState({ street: address ?? "", zip: zip ?? "" });
  const input = "block w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-ink placeholder:text-muted focus:border-brand focus:outline-none";
  return (
    <details className="px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold text-brand">{t("Change address")}</summary>
      <form action={action} className="mt-3 space-y-3">
        <Field label={t("Address")}>
          <AddressAutocomplete name="address_line" autoComplete="off" placeholder={t("123 Main St")} className={input}
            value={a.street} onChange={(street) => setA((x) => ({ ...x, street }))}
            onPick={(p) => setA({ street: [p.street, p.city, p.state].filter(Boolean).join(", "), zip: p.zip })} />
        </Field>
        <Field label={us ? "ZIP" : t("Postal code")}>
          <Input name="zip" inputMode={us ? "numeric" : "text"} value={a.zip} onChange={(e) => setA({ ...a, zip: e.target.value })} maxLength={10} />
        </Field>
        <p className="text-xs text-muted">{t("Only this visit changes. When the client moves, edit their profile: their upcoming visits follow.")}</p>
        <Button type="submit" kind="secondary">{t("Save address")}</Button>
      </form>
    </details>
  );
}
