import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth";
import { allOptions } from "@/lib/data/options";
import { todayYmd } from "@/lib/format";
import { receiptReaderOn } from "@/lib/receipt-reader";
import { Page, PageHeader } from "@/components/ui";
import { ExpenseForm } from "../expense-form";
import { readReceiptAction, saveExpenseAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Add expense") };
}

export default async function NewExpensePage() {
  const { t } = await getOwnerI18n();
  const staff = await requirePermission("reports");
  const opts = await allOptions(staff.businessId);
  return (
    <>
      <PageHeader title={t("Add expense")} back="/expenses" />
      <Page>
        <ExpenseForm action={saveExpenseAction.bind(null, null)} categories={opts.expense_category.map((o) => o.label)}
          today={todayYmd(staff.timezone)} reader={receiptReaderOn() ? readReceiptAction : null} />
      </Page>
    </>
  );
}
