"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { THEME_COOKIE, type AppTheme } from "@/lib/theme";

/** Light, dark or auto (follows the phone), kept on this phone for a year. */
export async function setThemeAction(theme: AppTheme) {
  await requireStaff();
  (await cookies()).set(THEME_COOKIE, ["light", "dark", "auto"].includes(theme) ? theme : "light",
    { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}
