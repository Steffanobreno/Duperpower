import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth";
import { sql } from "@/lib/db";
import { Card, Page, PageHeader } from "@/components/ui";
import { saveHoursAction } from "../actions";
import { HoursForm } from "../forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Working hours") };
}

export default async function HoursPage() {
  const { t } = await getOwnerI18n();
  const staff = await requirePermission("settings");
  const rows = await sql<{ weekday: number; start: string; end: string }[]>`
    select weekday, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as end
    from working_hours where staff_id = ${staff.staffId} order by weekday`;
  return (
    <>
      <PageHeader title={t("Working hours")} back="/settings" />
      <Page>
        <Card>
          <p className="mb-3 text-sm text-muted">
            {t("These are also the hours customers can request on your booking page: the whole visit has to fit before closing. Changing them does not move existing appointments.")}
          </p>
          <HoursForm action={saveHoursAction} hours={rows} />
        </Card>
      </Page>
    </>
  );
}
