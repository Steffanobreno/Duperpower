import "server-only";
import type { StaffContext } from "../auth";
import { sql } from "../db";

// Online requests that already got an answer (or never did, in time), newest first.
// Requests answered before the app kept the decision have no date: it's shown as not recorded.

export type RequestOutcome = "accepted" | "declined" | "withdrawn" | "expired" | "closed";
export type AnsweredRequest = {
  id: string; start_at: Date; client_id: string; client: string; provisional: boolean; pets: string | null;
  status: string; outcome: RequestOutcome; decided_at: Date | null; paid: boolean;
};

export function requestHistory(staff: StaffContext, show: "accepted" | "declined" | null, search = "") {
  const term = search.trim();
  const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  const digits = term.replace(/\D/g, "");
  return sql<AnsweredRequest[]>`
    select * from (
      select a.id, a.start_at, a.created_at, a.status, a.decided_at, c.id as client_id, c.provisional, c.phone,
        trim(c.first_name || ' ' || c.last_name) as client,
        (select string_agg(p.name, ' & ' order by p.name) from appointment_pets ap join pets p on p.id = ap.pet_id
          where ap.appointment_id = a.id) as pets,
        exists (select 1 from invoices i where i.appointment_id = a.id and i.status = 'closed') as paid,
        case when a.status = 'declined' then 'declined'
             when a.status = 'requested' then 'expired'
             when a.decision = 'withdrawn' and a.status in ('cancelled', 'no_show') then 'withdrawn'
             -- Cancelled before decisions were kept: no telling whether it had been accepted.
             when a.decision is null and a.status in ('cancelled', 'no_show') then 'closed'
             else 'accepted' end as outcome
      from appointments a join clients c on c.id = a.client_id
      where a.business_id = ${staff.businessId} and a.source = 'online' and a.status <> 'waitlist'
        and (a.status <> 'requested' or a.start_at <= now())) r
    where (${show}::text is null or r.outcome = ${show})
      and (${term} = '' or r.client ilike ${like} or r.pets ilike ${like}
           or (${digits} <> '' and r.phone like ${"%" + digits + "%"}))
    order by coalesce(r.decided_at, r.created_at) desc
    limit 100`;
}
