import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { allOptions } from "@/lib/data/options";
import { getExpense } from "@/lib/data/expenses";
import { sql } from "@/lib/db";
import { todayYmd } from "@/lib/format";
import { receiptReaderOn } from "@/lib/receipt-reader";
import { Page, PageHeader } from "@/components/ui";
import { ExpenseForm } from "../expense-form";
import { deleteExpenseAction, readReceiptAction, saveExpenseAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Expense") };
}

export default async function ExpensePage({ params }: PageProps<"/expenses/[id]">) {
  const { id } = await params;
  const { t } = await getOwnerI18n();
  const staff = await requirePermission("reports");
  const [e, opts] = await Promise.all([getExpense(staff, id), allOptions(staff.businessId)]);
  if (!e) notFound();
  // A monthly copy says which expense it repeats; the first one keeps the "Repeats" switch.
  const [first] = e.series_id && e.series_id !== e.id
    ? await sql<{ day: string }[]>`select day::text as day from expenses where id = ${e.series_id} and business_id = ${staff.businessId}` : [];
  return (
    <>
      <PageHeader title={t("Expense")} back={`/expenses?month=${e.day.slice(0, 7)}`} />
      <Page>
        <ExpenseForm action={saveExpenseAction.bind(null, e.id)} deleteAction={deleteExpenseAction.bind(null, e.id)}
          categories={opts.expense_category.map((o) => o.label)} initial={e} today={todayYmd(staff.timezone)}
          copyOf={first?.day ?? (e.series_id && e.series_id !== e.id ? "—" : null)} reader={receiptReaderOn() ? readReceiptAction : null} />
      </Page>
    </>
  );
}
