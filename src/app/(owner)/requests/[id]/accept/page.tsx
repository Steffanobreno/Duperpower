import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { sql } from "@/lib/db";
import { dayLabel, hm, money, phoneLabel, timeLabel, ymd } from "@/lib/format";
import { Button, Card, Page, PageHeader } from "@/components/ui";
import { acceptRequestAction, setStatusAction } from "../../../appointments/actions";
import { AcceptForm } from "./accept-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Accept request") };
}

/** Before accepting an online request: who, what, how much, and when (which can still change). */
export default async function AcceptRequestPage({ params }: PageProps<"/requests/[id]/accept">) {
  const { t } = await getOwnerI18n();
  const staff = await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [r] = await sql<{ status: string; start_at: Date; end_at: Date; client: string; phone: string; address_line: string | null; notes: string | null; total: number;
                          pets: { name: string; services: { name: string; price: number }[] }[] }[]>`
    select a.status, a.start_at, a.end_at, trim(c.first_name || ' ' || c.last_name) as client, c.phone, a.address_line, a.notes,
      coalesce((select sum(s.price_cents) from appointment_pets ap join appointment_services s on s.appointment_pet_id = ap.id
                where ap.appointment_id = a.id), 0)::int as total,
      coalesce((select json_agg(json_build_object('name', p.name, 'services',
                  coalesce((select json_agg(json_build_object('name', s.name, 'price', s.price_cents) order by s.created_at)
                            from appointment_services s where s.appointment_pet_id = ap.id), '[]'::json)) order by p.name)
                from appointment_pets ap join pets p on p.id = ap.pet_id where ap.appointment_id = a.id), '[]'::json) as pets
    from appointments a join clients c on c.id = a.client_id
    where a.id = ${id} and a.business_id = ${staff.businessId}`;
  if (!r) notFound();
  if (r.status !== "requested") redirect(`/appointments/${id}`);
  const tz = staff.timezone;
  const minutes = Math.round((r.end_at.getTime() - r.start_at.getTime()) / 60000);
  return (
    <>
      <PageHeader title={t("Accept request")} back="/requests" />
      <Page>
        <Card className="space-y-3">
          <div>
            <p className="text-lg font-bold">{r.client}</p>
            <p className="text-sm text-muted">{phoneLabel(r.phone)}</p>
          </div>
          <p className="rounded-xl bg-brand-soft px-3 py-2 text-sm">
            {t("Asked for")}: <span className="font-semibold">{dayLabel(r.start_at, tz)} · {timeLabel(r.start_at, tz)}</span>
            <span className="text-muted"> · {t("{n} min", { n: minutes })}</span>
          </p>
          <ul className="space-y-2 text-sm">
            {r.pets.map((p) => (
              <li key={p.name}>
                <p className="font-semibold">{p.name}</p>
                {p.services.map((s, i) => (
                  <p key={i} className="flex justify-between gap-2 text-muted"><span>{s.name}</span><span className="tabular-nums">{money(s.price)}</span></p>
                ))}
              </li>
            ))}
          </ul>
          <p className="flex justify-between border-t border-line pt-2 font-semibold"><span>{t("Total")}</span><span className="tabular-nums">{money(r.total)}</span></p>
          {r.address_line && <p className="text-sm">{r.address_line}</p>}
          {r.notes && <p className="whitespace-pre-line rounded-xl bg-soft p-2 text-sm">{r.notes}</p>}
        </Card>
        <Card>
          <AcceptForm action={acceptRequestAction.bind(null, id)} date={ymd(r.start_at, tz)} time={hm(r.start_at, tz)} />
        </Card>
        <form action={setStatusAction.bind(null, id, "declined")}>
          <Button type="submit" kind="ghost" className="w-full text-danger!">{t("Decline")}</Button>
        </form>
      </Page>
    </>
  );
}
