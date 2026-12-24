import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/app-link";
import { PetCodeChips, TagChips } from "@/components/chips";
import { PetPhoto } from "@/components/pet-photo";
import { ButtonLink, Card, Notice, Page, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { getPet, lastCompletedVisit } from "@/lib/data/clients";
import { petGrooms } from "@/lib/data/grooms";
import { petCodesFor } from "@/lib/data/options";
import { alertText, vaccineAlerts } from "@/lib/data/vaccines";
import { dayLabel, money, sizeLabel, todayYmd, weightOut } from "@/lib/format";
import { getOwnerI18n } from "@/lib/i18n/server";

// What the groomer needs beside the dog, to read only: how to handle them, then the last visit.
// Changing anything is behind "Edit pet". Nothing here is shown to clients.

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Pet care card") };
}

export default async function PetCarePage({ params }: PageProps<"/clients/[id]/pets/[petId]/care">) {
  const { t } = await getOwnerI18n();
  const staff = await requireStaff();
  const { id, petId } = await params;
  const pet = await getPet(staff, petId);
  if (!pet || pet.client_id !== id) notFound();
  const [codes, grooms, alerts, last] = await Promise.all([
    petCodesFor([petId]), petGrooms(staff, petId), vaccineAlerts(staff, [petId], todayYmd(staff.timezone)), lastCompletedVisit(staff, petId),
  ]);
  const onPet = codes.get(petId) ?? [];
  const cut = grooms[0];
  const handling = onPet.length > 0 || pet.behavior_tags.length > 0 || !!pet.behavior || !!pet.notes || alerts.length > 0;
  const weight = pet.weight_lbs ? `${weightOut(pet.weight_lbs, staff.region.kg)} ${staff.region.kg ? "kg" : "lb"}` : null;
  return (
    <>
      <PageHeader title={t("Pet care card")} back={`/clients/${id}`} />
      <Page>
        <Card className="flex items-center gap-4">
          <PetPhoto petId={petId} version={pet.photo_version} name={pet.name} size={72} />
          <div className="min-w-0 flex-1">
            <p className="break-words text-xl font-bold">{pet.name}</p>
            <p className="break-words text-sm text-muted">{[pet.breed, t(sizeLabel(pet.size_class)), weight, pet.coat_type].filter(Boolean).join(" · ")}</p>
          </div>
        </Card>
        {pet.deceased_at && <Notice kind="warn">{t("{name} passed away", { name: pet.name })}</Notice>}

        <Card className="space-y-3">
          <h2 className="font-bold">{t("Handling and care")}</h2>
          {!handling && <p className="text-sm text-muted">{t("No grooming notes yet")}</p>}
          {(onPet.length > 0 || pet.behavior_tags.length > 0) && (
            <div className="flex flex-wrap gap-1"><PetCodeChips codes={onPet} /><TagChips tags={pet.behavior_tags} /></div>
          )}
          {pet.behavior && <p className="whitespace-pre-line break-words font-semibold text-warn">{pet.behavior}</p>}
          {pet.notes && <p className="whitespace-pre-line break-words text-sm">{pet.notes}</p>}
          {alerts.map((v) => (
            <p key={v.name} className={`text-sm font-semibold ${v.expired ? "text-danger" : "text-warn"}`}>{alertText(v)}</p>
          ))}
        </Card>

        <Card className="space-y-2">
          <h2 className="font-bold">{t("Last completed visit")}</h2>
          {!last ? <p className="text-sm text-muted">{t("No completed visit yet")}</p> : (
            <>
              <p className="flex flex-wrap justify-between gap-x-3">
                <span className="font-semibold">{dayLabel(last.start_at, staff.timezone)}</span>
                {last.services.length > 0 && <span className="font-semibold">{money(last.price_cents)}</span>}
              </p>
              {last.services.length > 0 && <p className="break-words text-sm">{last.services.join(", ")}</p>}
              {(staff.can.all_appointments || last.staff_id === staff.staffId) && (
                <Link href={`/appointments/${last.id}`} className="inline-block text-sm font-semibold text-brand">{t("Open appointment")} ›</Link>
              )}
            </>
          )}
          {cut && (
            <div className="border-t border-line pt-2 text-sm">
              <p className="text-muted">{t("Last cut")} · {dayLabel(cut.day, staff.timezone)}</p>
              <p className="break-words">{[cut.blade, cut.style].filter(Boolean).join(" · ") || "—"}</p>
              {cut.note && <p className="whitespace-pre-line break-words">{cut.note}</p>}
              {cut.has_photo && (
                // eslint-disable-next-line @next/next/no-img-element -- a small private photo
                <img src={`/api/grooms/${cut.id}/photo?v=${cut.v}`} alt={t("{name} on {day}", { name: pet.name, day: dayLabel(cut.day, staff.timezone) })}
                  className="mt-2 max-h-64 rounded-lg object-contain" />
              )}
            </div>
          )}
        </Card>

        {/* The form takes the card's place, so after saving, back goes to where the card was opened from. */}
        <ButtonLink kind="secondary" replace href={`/clients/${id}/pets/${petId}`} className="w-full">{t("Edit pet")}</ButtonLink>
      </Page>
    </>
  );
}
