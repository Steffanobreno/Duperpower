import { getStaff } from "@/lib/auth";
import { receiptOf } from "@/lib/data/expenses";

// The invoice photo or PDF of an expense, for the business's staff who can see reports.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return new Response("Not logged in", { status: 401 });
  if (!staff.can.reports) return new Response("Not allowed", { status: 403 });
  const r = await receiptOf(staff, (await params).id);
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(r.data), {
    headers: { "Content-Type": r.type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Content-Disposition": "inline" },
  });
}
