"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { sql } from "@/lib/db";
import { recalcInvoice, syncInvoiceServices } from "@/lib/data/invoices";

export type ReportEditState = { error?: string; saved?: number } | undefined;

const cents = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "").replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100);
};

/**
 * Corrects a visit from the client report: each service's price (`price_<line id>`) and the tip
 * (all of the visit's tips, kept on its last payment). The bill follows: its service lines are
 * rewritten, and it opens again when it's no longer covered (or closes once it is).
 */
export async function saveReportVisitAction(clientId: string, appointmentId: string, _: ReportEditState, form: FormData): Promise<ReportEditState> {
  const staff = await requirePermission("payments");
  const [appt] = await sql`select id from appointments where id = ${appointmentId} and client_id = ${clientId} and business_id = ${staff.businessId}`;
  if (!appt) return { error: "Appointment not found." };
  const lines = await sql<{ id: string; price_cents: number }[]>`
    select s.id, s.price_cents from appointment_services s join appointment_pets ap on ap.id = s.appointment_pet_id
    where ap.appointment_id = ${appointmentId}`;
  const prices = new Map<string, number>();
  for (const l of lines) {
    if (!form.has(`price_${l.id}`)) continue;
    const c = cents(form.get(`price_${l.id}`));
    if (!Number.isFinite(c) || c > 1_000_000) return { error: "Check the prices." };
    if (c !== l.price_cents) prices.set(l.id, c);
  }
  const [inv] = await sql<{ id: string }[]>`select id from invoices where appointment_id = ${appointmentId} and business_id = ${staff.businessId}`;
  const pays = inv ? await sql<{ id: string; amount_cents: number; tip_cents: number }[]>`
    select id, amount_cents, tip_cents from payments where invoice_id = ${inv.id} order by received_at, created_at` : [];
  let tip: { id: string; cents: number } | null = null;
  if (form.has("tip") && pays.length) {
    const c = cents(form.get("tip") || "0");
    if (!Number.isFinite(c) || c > 1_000_000) return { error: "Check the tip." };
    const last = pays[pays.length - 1];
    const others = pays.slice(0, -1).reduce((s, p) => s + p.tip_cents, 0);
    const own = c - others;
    if (own < 0 || last.amount_cents + own <= 0) return { error: "Change this tip on the visit's checkout." };
    if (own !== last.tip_cents) tip = { id: last.id, cents: own };
  }
  if (!prices.size && !tip) return { saved: Date.now() };

  await sql.begin(async (tx) => {
    for (const [id, c] of prices) await tx`update appointment_services set price_cents = ${c}, updated_at = now() where id = ${id}`;
    if (tip) await tx`update payments set tip_cents = ${tip.cents}, updated_at = now() where id = ${tip.id}`;
    if (inv) {
      if (prices.size) await syncInvoiceServices(tx, appointmentId, inv.id);
      else await recalcInvoice(tx, inv.id);
      await tx`update invoices set status = 'open', closed_at = null where id = ${inv.id} and status = 'closed' and paid_cents < total_cents`;
      await tx`update invoices set status = 'closed', closed_at = now() where id = ${inv.id} and status = 'open' and paid_cents >= total_cents and paid_cents > 0`;
    }
  });
  revalidatePath(`/clients/${clientId}/report`);
  revalidatePath(`/clients/${clientId}`);
  revalidatePath(`/appointments/${appointmentId}`);
  revalidatePath(`/appointments/${appointmentId}/checkout`);
  revalidatePath("/reports");
  return { saved: Date.now() };
}
