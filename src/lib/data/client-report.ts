import { sql } from "@/lib/db";
import type { StaffContext } from "@/lib/auth";

export type ReportLine = { id: string; pet: string; name: string; price: number };
export type ReportVisit = {
  id: string;
  start_at: Date;
  status: string;
  lines: ReportLine[];
  /** Services added up (from the visit itself, so a visit not checked out yet counts too). */
  services: number;
  /** Discounts (negative), charges and tax on its bill. */
  adjustments: number;
  tips: number;
  /** Paid toward the bill (tips apart). */
  paid: number;
  payments: number;
  owed: number;
};

/**
 * One client's visits between two local days (cancelled, declined and no-show left out), with
 * their services, bill and payments, and the sums: by visit, by service and by pet.
 */
export async function clientReport(staff: StaffContext, clientId: string, from: string, to: string) {
  const rows = await sql<Omit<ReportVisit, "owed">[]>`
    select a.id, a.start_at, a.status,
      coalesce((select json_agg(json_build_object('id', s.id, 'pet', p.name, 'name', s.name, 'price', s.price_cents)
                                order by p.name, s.created_at)
                from appointment_pets ap join pets p on p.id = ap.pet_id
                join appointment_services s on s.appointment_pet_id = ap.id
                where ap.appointment_id = a.id), '[]') as lines,
      coalesce((select sum(s.price_cents) from appointment_pets ap join appointment_services s on s.appointment_pet_id = ap.id
                where ap.appointment_id = a.id), 0)::int as services,
      coalesce((select sum(x.amount_cents) from invoice_items x where x.invoice_id = i.id
                and x.kind in ('discount', 'fee', 'tax', 'product')), 0)::int as adjustments,
      coalesce((select sum(tip_cents) from payments where invoice_id = i.id), 0)::int as tips,
      coalesce((select sum(amount_cents) from payments where invoice_id = i.id), 0)::int as paid,
      coalesce((select count(*) from payments where invoice_id = i.id), 0)::int as payments
    from appointments a
    left join invoices i on i.appointment_id = a.id
    where a.client_id = ${clientId} and a.business_id = ${staff.businessId}
      and a.status not in ('cancelled', 'declined', 'no_show')
      and (a.start_at at time zone ${staff.timezone})::date between ${from}::date and ${to}::date
    order by a.start_at desc`;
  // Owed only once the visit happened (a booked one isn't a debt yet).
  const visits: ReportVisit[] = rows.map((v) => ({
    ...v,
    owed: v.status === "completed" ? Math.max(v.services + v.adjustments - v.paid, 0) : 0,
  }));

  const byService = new Map<string, { name: string; count: number; total: number }>();
  const byPet = new Map<string, { name: string; visits: number; total: number }>();
  for (const v of visits) {
    const petsHere = new Set<string>();
    for (const l of v.lines) {
      const s = byService.get(l.name) ?? { name: l.name, count: 0, total: 0 };
      s.count++;
      s.total += l.price;
      byService.set(l.name, s);
      const p = byPet.get(l.pet) ?? { name: l.pet, visits: 0, total: 0 };
      if (!petsHere.has(l.pet)) p.visits++;
      petsHere.add(l.pet);
      p.total += l.price;
      byPet.set(l.pet, p);
    }
  }
  const sum = (f: (v: ReportVisit) => number) => visits.reduce((s, v) => s + f(v), 0);
  return {
    visits,
    totals: {
      visits: visits.length,
      services: sum((v) => v.lines.length),
      servicesTotal: sum((v) => v.services),
      adjustments: sum((v) => v.adjustments),
      tips: sum((v) => v.tips),
      paid: sum((v) => v.paid + v.tips),
      owed: sum((v) => v.owed),
      upcoming: visits.filter((v) => v.status !== "completed" && v.start_at > new Date()).length,
    },
    byService: [...byService.values()].sort((a, b) => b.total - a.total),
    byPet: [...byPet.values()].sort((a, b) => b.total - a.total),
  };
}
