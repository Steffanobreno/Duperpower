"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { saveGoal } from "@/lib/data/goals";
import { parseMoney } from "@/lib/format";

/** The month's revenue goal, typed in dollars (or the business's currency). Empty or 0 clears it. */
export async function setGoalAction(month: string, form: FormData) {
  const staff = await requirePermission("reports");
  if (!/^\d{4}-\d{2}$/.test(month)) return;
  const cents = parseMoney(form.get("goal")) ?? 0;
  if (cents > 1_000_000_000) return;
  await saveGoal(staff, month, cents);
  revalidatePath("/reports");
}

/** Light or dark money panels, kept on this phone for a year. */
export async function setPanelThemeAction(theme: "light" | "dark") {
  await requirePermission("reports");
  const { cookies } = await import("next/headers");
  (await cookies()).set("panel_theme", theme === "dark" ? "dark" : "light", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/reports");
  revalidatePath("/today");
}
