"use client"; // Error boundaries must be Client Components
import { useEffect, useState } from "react";
import { buttonClass } from "@/components/button-styles";

// The booking page failed to load: almost always the free database waking up, or a weak signal.
// A client shouldn't see a bare "server error": it tries again on its own a couple of times
// (the second try usually works), and only then shows a friendly message with a button.
// No language provider sits above this screen, so it picks its few words from the browser.
const WORDS = {
  en: ["Loading…", "That took too long", "Your connection dropped or the page was waking up. Please try again.", "Try again"],
  es: ["Cargando…", "Tardó demasiado", "Se cortó la conexión o la página estaba despertando. Inténtalo de nuevo.", "Intentar de nuevo"],
  pt: ["Carregando…", "Demorou demais", "A conexão caiu ou a página estava acordando. Tente de novo.", "Tentar de novo"],
} as const;
const KEY = "book-error-retries";
const MAX_AUTO = 2;

export default function BookError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const [auto, setAuto] = useState(true);
  const [words, setWords] = useState<readonly string[]>(WORDS.en);

  useEffect(() => {
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    // Read the browser (language, earlier tries) after the first paint, so it matches the server's.
    const first = setTimeout(() => {
      const lang = (navigator.language || "en").slice(0, 2) as keyof typeof WORDS;
      if (WORDS[lang]) setWords(WORDS[lang]);
      let tries = 0;
      // Tries count only for this failure: older than a minute means the page loaded in between.
      try {
        const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { n: number; at: number } | null;
        tries = saved && Date.now() - saved.at < 60_000 ? saved.n : 0;
      } catch { /* private mode */ }
      if (tries >= MAX_AUTO) {
        setAuto(false);
        return;
      }
      retryTimer = setTimeout(() => {
        try { sessionStorage.setItem(KEY, JSON.stringify({ n: tries + 1, at: Date.now() })); } catch { /* private mode */ }
        retry();
      }, 1500 * (tries + 1));
    }, 0);
    return () => { clearTimeout(first); clearTimeout(retryTimer); };
  }, [error, retry]);

  const again = () => {
    try { sessionStorage.removeItem(KEY); } catch { /* private mode */ }
    window.location.reload();
  };

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      {auto ? (
        <>
          <span aria-hidden className="h-10 w-10 animate-spin rounded-full border-4 border-line border-t-brand" />
          <p role="status" className="text-muted">{words[0]}</p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-extrabold">{words[1]}</h1>
          <p className="text-muted">{words[2]}</p>
          <button type="button" onClick={again} className={buttonClass("primary", "w-full py-3.5")}>{words[3]}</button>
          {error.digest && <p className="text-xs text-muted">{error.digest}</p>}
        </>
      )}
    </main>
  );
}
