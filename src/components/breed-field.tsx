"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { breedSuggestions, isKnownBreed } from "@/lib/breeds";

/**
 * A breed input with its own list of suggestions under it, used by every pet form and online
 * booking. The list is rendered by the page, not the browser's datalist, which iOS Safari doesn't
 * show reliably. Any text can still be typed (mixes, rare breeds). `own` are the business's breeds,
 * suggested first. Controlled with value/onChange, or uncontrolled with defaultValue.
 */
export function BreedField({
  label, name, value, defaultValue = "", onChange, own = [], placeholder, icon,
  className = "block space-y-1", labelClassName = "text-sm font-medium text-ink",
  inputClassName = "block w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-ink placeholder:text-muted focus:border-brand focus:outline-none",
}: {
  label: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (breed: string) => void;
  own?: readonly string[];
  placeholder?: string;
  /** Shown inside the input on the left (the input's class must leave room for it). */
  icon?: ReactNode;
  className?: string;
  labelClassName?: string;
  inputClassName?: string;
}) {
  const [typed, setTyped] = useState(defaultValue);
  const text = value ?? typed;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const matches = open && !isKnownBreed(text, own) ? breedSuggestions(text, own) : [];
  const shown = matches.length > 0;
  const list = useRef<HTMLUListElement>(null);
  // On a phone the list can open behind the tab bar or the keyboard: bring it into view
  // (scroll-mb-24 keeps it clear of the tab bar).
  useEffect(() => {
    if (shown) list.current?.scrollIntoView({ block: "nearest" });
  }, [shown]);

  const change = (v: string) => {
    if (value === undefined) setTyped(v);
    onChange?.(v);
  };
  const pick = (b: string) => {
    change(b);
    setOpen(false);
    setActive(-1);
  };
  return (
    <div className="relative">
      <label className={className}>
        <span className={labelClassName}>{label}</span>
        <span className="relative block">
          {icon && <span className="pointer-events-none absolute left-4 top-1/2 flex -translate-y-1/2 text-muted">{icon}</span>}
          <input name={name} aria-label={label} autoComplete="off" autoCapitalize="words" placeholder={placeholder} className={inputClassName}
            role="combobox" aria-autocomplete="list" aria-expanded={shown} aria-controls={listId}
            aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
            value={text}
            onFocus={() => { clearTimeout(closing.current); setOpen(true); }}
            onChange={(e) => { change(e.target.value); setOpen(true); setActive(-1); }}
            // Late, so a tap on a suggestion lands before the list goes away.
            onBlur={() => { closing.current = setTimeout(() => setOpen(false), 150); }}
            onKeyDown={(e) => {
              if (!shown) return;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => (e.key === "ArrowDown" ? Math.min(a + 1, matches.length - 1) : Math.max(a - 1, -1)));
              } else if (e.key === "Enter" && active >= 0 && active < matches.length) {
                e.preventDefault(); // pick, don't send the form
                pick(matches[active]);
              } else if (e.key === "Escape") {
                setOpen(false);
              }
            }} />
        </span>
      </label>
      {shown && (
        <ul ref={list} id={listId} role="listbox"
          className="absolute inset-x-0 z-20 mt-1 max-h-80 scroll-mb-24 overflow-y-auto rounded-2xl border border-line bg-surface shadow-lg">
          {matches.map((b, i) => (
            <li key={b} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <button type="button" tabIndex={-1}
                className={`block min-h-12 w-full px-4 py-3 text-left hover:bg-brand-soft ${i === active ? "bg-brand-soft" : ""}`}
                onMouseDown={(e) => e.preventDefault()} onClick={() => pick(b)}>
                {b}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
