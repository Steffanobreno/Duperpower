import "server-only";
import { cookies } from "next/headers";

// The owner app's look, kept on this phone: light (the default), dark, or auto (follows the phone).
export type AppTheme = "light" | "dark" | "auto";
export const THEME_COOKIE = "app_theme";

export async function appTheme(): Promise<AppTheme> {
  const v = (await cookies()).get(THEME_COOKIE)?.value;
  return v === "dark" || v === "auto" ? v : "light";
}
