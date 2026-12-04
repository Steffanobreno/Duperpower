"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { saveGoal } from "@/lib/data/goals";

/** The month's revenue goal, typed in dollars (or the business's currency). Empty or 0 clears it. */
export async function setGoalAction(month: string, form: FormData) {
  const staff = await requirePermission("reports");
  if (!/^\d{4}-\d{2}$/.test(month)) return;
  const amount = Number(String(form.get("goal") ?? "").replace(/[^\d.]/g, ""));
  if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) return;
  await saveGoal(staff, month, Math.round(amount * 100));
  revalidatePath("/reports");
}
