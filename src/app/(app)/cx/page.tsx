import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { money, fmtDate, daysUntil } from "@/lib/format";
import { EncashmentBadge } from "@/components/StatusBadge";
import type { EncashmentStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function CxQueuePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  const role = profile?.role ?? "uploader";

  if (role !== "cx_agent" && role !== "admin") redirect("/");

  const { data: bounced } = await supabase
    .from("mail_orders")
    .select("id, form_no, customer_name, phone, email, mail_order_amount, encashment_status, created_at")
    .eq("encashment_status", "rejected")
    .order("created_at", { ascending: false });

  const { data: onHold } = await supabase
    .from("mail_orders")
    .select("id, form_no, customer_name, phone, email, mail_order_amount, encashment_status, created_at")
    .eq("encashment_status", "on_hold")
    .order("created_at", { ascending: false });

  const { data: refundExp } = await supabase
    .from("mail_orders")
    .select("id, form_no, customer_name, phone, email, refund_amount, refund_reaching_on, encashment_status")
    .not("refund_reaching_on", "is", null)
    .order("refund_reaching_on");

  const expiring = (refundExp ?? []).filter(r => {
    const d = daysUntil(r.refund_reaching_on);
    return d !== null && d <= 30 && d >= 0;
  });

  return (
    <div className="mx-auto max-w-4xl px-5 py-8">
      <p className="eyebrow">CX Team</p>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5 mb-8">
        Customer Queue
      </h1>

      <div className="space-y-8">
        <Group title="Bounced / Rejected Payments" count={bounced?.length ?? 0} accent="postal">
          <OrderList rows={bounced ?? []} />
        </Group>

        <Group title="On Hold — Payment Not Reflected" count={onHold?.length ?? 0} accent="warn">
          <OrderList rows={onHold ?? []} />
        </Group>

        <Group title="Refund Expiring Within 30 Days" count={expiring.length} accent="postal">
          {expiring.length === 0 ? (
            <Empty />
          ) : (
            <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-line bg-paper/60">
                  <Th>Form No</Th><Th>Customer</Th><Th>Phone</Th>
                  <Th right>Refund Amt</Th><Th>Expires</Th>
                </tr></thead>
                <tbody>
                  {expiring.map(r => (
                    <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper/60">
                      <Td><Link href={`/orders/${r.id}`} className="font-mono hover:text-teal">{r.form_no || "—"}</Link></Td>
                      <Td><Link href={`/orders/${r.id}`} className="font-medium hover:text-teal">{r.customer_name || "—"}</Link></Td>
                      <Td mono>{r.phone || "—"}</Td>
                      <Td right mono>{money(r.refund_amount)}</Td>
                      <Td><span className="text-postal font-medium">{fmtDate(r.refund_reaching_on)} ({daysUntil(r.refund_reaching_on)}d)</span></Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Group>
      </div>
    </div>
  );
}

function OrderList({ rows }: { rows: Array<Record<string, unknown>> }) {
  if (rows.length === 0) return <Empty />;
  return (
    <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line bg-paper/60">
          <Th>Form No</Th><Th>Customer</Th><Th>Phone</Th><Th>Email</Th>
          <Th right>Amount</Th><Th>Status</Th>
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id as string} className="border-b border-line last:border-0 hover:bg-paper/60">
              <Td><Link href={`/orders/${r.id}`} className="font-mono hover:text-teal">{(r.form_no as string) || "—"}</Link></Td>
              <Td><Link href={`/orders/${r.id}`} className="font-medium hover:text-teal">{(r.customer_name as string) || "—"}</Link></Td>
              <Td mono>{(r.phone as string) || "—"}</Td>
              <Td>{(r.email as string) || "—"}</Td>
              <Td right mono>{money(r.mail_order_amount as number)}</Td>
              <Td><EncashmentBadge status={r.encashment_status as EncashmentStatus} /></Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Group({ title, count, accent, children }: { title: string; count: number; accent: "postal" | "warn"; children: React.ReactNode }) {
  const color = accent === "postal" ? "text-postal" : "text-marigold";
  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <h2 className="font-[family-name:var(--font-display)] font-semibold">{title}</h2>
        <span className={`font-mono text-sm font-semibold ${color}`}>{count}</span>
      </div>
      {children}
    </div>
  );
}

function Empty() {
  return <p className="text-sm text-ink-faint py-4">Nothing here — all clear.</p>;
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`eyebrow px-4 py-3 font-normal text-left ${right ? "text-right" : ""}`}>{children}</th>;
}
function Td({ children, mono, right }: { children: React.ReactNode; mono?: boolean; right?: boolean }) {
  return <td className={`px-4 py-3 ${mono ? "font-mono" : ""} ${right ? "text-right" : ""}`}>{children}</td>;
}
