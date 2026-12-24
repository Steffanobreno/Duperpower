import "server-only";
import { cookies } from "next/headers";

// The money panels (Reports and the month card on Today) come light or dark; the owner picks.
export type PanelTheme = "light" | "dark";
export const PANEL_THEME_COOKIE = "panel_theme";

export async function panelTheme(): Promise<PanelTheme> {
  return (await cookies()).get(PANEL_THEME_COOKIE)?.value === "dark" ? "dark" : "light";
}
