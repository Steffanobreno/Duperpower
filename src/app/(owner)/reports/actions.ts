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

