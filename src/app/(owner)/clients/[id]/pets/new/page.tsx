import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { allOptions, clientBreeds } from "@/lib/data/options";
import { petOptions } from "../../../options";
import { bookingSlot } from "@/lib/booking-slot";
import { fullName, getClient } from "@/lib/data/clients";
import { Card, Notice, Page, PageHeader } from "@/components/ui";
import { savePetAction } from "../../../actions";
import { PetForm } from "../../../forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("New pet") };
}

export default async function NewPetPage({ params, searchParams }: PageProps<"/clients/[id]/pets/new">) {
  const { t } = await getOwnerI18n();
  const staff = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const first = sp.first === "1";
  const [client, lists, breeds] = await Promise.all([getClient(staff, id), allOptions(staff.businessId), clientBreeds(staff.businessId)]);
  if (!client) notFound();
  return (
    <>
      {/* Right after a new client: the client is saved, so ← goes to them (never the new client form). */}
      <PageHeader title={t("New pet for {name}", { name: fullName(client) })} back={`/clients/${id}`} home={first ? `/clients/${id}` : undefined} />
      <Page>
        {first && <Notice kind="success">{t("Client saved. Now add their pet.")}</Notice>}
        <Card>
          <PetForm action={savePetAction.bind(null, id, null)} offerBooking slot={bookingSlot(sp)} options={petOptions(lists, breeds)} />
        </Card>
      </Page>
    </>
  );
}
