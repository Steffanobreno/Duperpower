import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { allOptions, clientBreeds } from "@/lib/data/options";
import { bookingSlot } from "@/lib/booking-slot";
import { clientOptions, petOptions } from "../options";
import { Card, Page, PageHeader } from "@/components/ui";
import { createClientAction } from "../actions";
import { ClientForm } from "../forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("New client") };
}

export default async function NewClientPage({ searchParams }: PageProps<"/clients/new">) {
  const { t } = await getOwnerI18n();
  const staff = await requireStaff();
  const [lists, breeds] = await Promise.all([allOptions(staff.businessId), clientBreeds(staff.businessId)]);
  return (
    <>
      <PageHeader title={t("New client")} back="/clients" />
      <Page>
        <Card>
          <ClientForm action={createClientAction} slot={bookingSlot(await searchParams)} submitLabel={t("Save and add a pet")} options={clientOptions(lists)} breeds={petOptions(lists, breeds).breeds} />
        </Card>
      </Page>
    </>
  );
}
