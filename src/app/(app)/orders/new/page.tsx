import { Uploader } from "@/components/Uploader";
import { ImportButton } from "@/components/ImportButton";
import { ImportHistory } from "@/components/ImportHistory";
import { ScanMatchImport } from "@/components/ScanMatchImport";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { hasRole } from "@/lib/format";
import type { ImportBatchRow } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function NewOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string }>;
}) {
  const { customerId } = await searchParams;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user!.id).single();
  const roles = profile?.role ?? ["uploader"];
  const canUpload = hasRole(roles, "uploader");

  // Arrived via a customer's "+ Add order"/"+ Add document" button — the new
  // scan gets attached to this customer at upload time (before AI even reads
  // it), so it shows up on their profile immediately regardless of what the
  // scan says.
  const targetCustomer = customerId
    ? (await supabase.from("customers").select("id, customer_name, phone, email").eq("id", customerId).single()).data
    : null;

  let importBatches: ImportBatchRow[] = [];
  if (canUpload) {
    const { data: batches } = await supabase
      .from("import_batches")
      .select("id, filename, imported_by, row_count, skipped_count, skip_reasons, imported_at, undone_at, undone_by")
      .order("imported_at", { ascending: false })
      .limit(20);

    const userIds = [...new Set((batches ?? []).flatMap(b => [b.imported_by, b.undone_by]).filter(Boolean))] as string[];
    const nameMap = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: people } = await supabase.from("profiles").select("id, full_name, email").in("id", userIds);
      for (const p of people ?? []) nameMap.set(p.id, p.full_name || p.email || "Someone");
    }

    importBatches = (batches ?? []).map(b => ({
      id: b.id,
      filename: b.filename,
      imported_by: b.imported_by,
      imported_by_name: b.imported_by ? (nameMap.get(b.imported_by) ?? null) : null,
      row_count: b.row_count,
      skipped_count: b.skipped_count ?? 0,
      skip_reasons: b.skip_reasons ?? [],
      imported_at: b.imported_at,
      undone_at: b.undone_at,
      undone_by_name: b.undone_by ? (nameMap.get(b.undone_by) ?? null) : null,
    }));
  }

  return (
    <div className="mx-auto max-w-xl px-5 py-8">
      <Link href="/orders" className="eyebrow hover:text-ink transition-colors">← Orders</Link>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-2 mb-8">
        New Mail Order
      </h1>

      {canUpload ? (
        <div className="space-y-6">
          {customerId && (
            <div className="rounded-xl border border-teal/30 bg-teal-tint px-4 py-3">
              {targetCustomer ? (
                <p className="text-sm text-ink">
                  Uploading for <span className="font-semibold">{targetCustomer.customer_name || "this customer"}</span>
                  {targetCustomer.phone || targetCustomer.email ? (
                    <span className="text-ink-soft"> — {[targetCustomer.phone, targetCustomer.email].filter(Boolean).join(" · ")}</span>
                  ) : null}
                  . New scans will be attached to their profile.{" "}
                  <Link href="/orders/new" className="text-teal hover:underline">Not them? Upload without linking →</Link>
                </p>
              ) : (
                <p className="text-sm text-postal">That customer couldn&rsquo;t be found — uploads here won&rsquo;t be linked to anyone.</p>
              )}
            </div>
          )}

          <div className="rounded-xl border border-line bg-surface p-6 shadow-card">
            <h2 className="font-[family-name:var(--font-display)] font-semibold mb-1">Upload scans</h2>
            <p className="text-sm text-ink-soft mb-4">PDF or image of the physical mail order form — drop one or a whole batch at once.</p>
            <Uploader customerId={targetCustomer?.id} />
          </div>

          <div className="rounded-xl border border-line bg-surface p-6 shadow-card">
            <h2 className="font-[family-name:var(--font-display)] font-semibold mb-1">Import from Excel</h2>
            <p className="text-sm text-ink-soft mb-4">
              Upload a spreadsheet (.xlsx) to import multiple orders at once.
              Each row becomes one order.
            </p>
            <ImportButton />
          </div>

          <div className="rounded-xl border border-line bg-surface p-6 shadow-card">
            <h2 className="font-[family-name:var(--font-display)] font-semibold mb-1">Attach Scans to Imported Orders</h2>
            <p className="text-sm text-ink-soft mb-4">
              After a bulk Excel import, select the folder of scanned PDFs/images —
              each file is matched to an order by filename = Form No.
            </p>
            <ScanMatchImport />
          </div>

          <div className="rounded-xl border border-line bg-surface p-6 shadow-card">
            <h2 className="font-[family-name:var(--font-display)] font-semibold mb-1">Import History</h2>
            <p className="text-sm text-ink-soft mb-4">
              Every bulk import, with the option to undo one if it went wrong.
            </p>
            <ImportHistory batches={importBatches} />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-8 text-center">
          <p className="text-sm text-ink-soft">
            Only uploaders can create new orders. You can view existing orders on the{" "}
            <Link href="/orders" className="text-teal hover:underline">Orders</Link> page.
          </p>
        </div>
      )}
    </div>
  );
}
