import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fmtDate } from "@/lib/format";
import { FileIcon } from "@/components/shell/icons";
import { CustomerLink } from "@/components/CustomerLink";
import { SortToggleHeader } from "@/components/SortToggleHeader";

export const dynamic = "force-dynamic";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ dir?: string }>;
}) {
  const { dir } = await searchParams;

  const supabase = await createClient();

  const { data: orders } = await supabase
    .from("mail_orders")
    .select("id, file_path, original_filename, mime_type, customer_name, email, customer_id, form_no, uploader_id, entry_mode, created_at")
    .not("file_path", "is", null)
    .order("created_at", { ascending: dir === "asc" })
    .limit(300);

  const rows = orders ?? [];

  const uploaderIds = [...new Set(rows.map((r) => r.uploader_id).filter(Boolean))];
  const uploaderMap = new Map<string, string>();
  if (uploaderIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles").select("id, full_name, email").in("id", uploaderIds);
    for (const p of profiles ?? []) {
      uploaderMap.set(p.id, p.full_name || p.email || "—");
    }
  }

  const admin = createAdminClient();
  const withUrls = await Promise.all(
    rows.map(async (r) => {
      let url: string | null = null;
      if (r.file_path) {
        const { data } = await admin.storage.from("scans").createSignedUrl(r.file_path, 3600);
        url = data?.signedUrl ?? null;
      }
      return { ...r, url };
    })
  );

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">
      <p className="eyebrow">Files</p>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5 mb-1">Documents</h1>
      <p className="text-sm text-ink-soft mb-6">Every scanned order form and cheque uploaded into the system.</p>

      {withUrls.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-12 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-semibold">No documents yet</p>
          <p className="text-sm text-ink-soft mt-1">Scans uploaded via New Order will appear here.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-paper/60">
                <Th>File</Th>
                <Th>Order</Th>
                <Th>Customer</Th>
                <Th>Uploaded By</Th>
                <th className="eyebrow px-4 py-3 font-normal text-left whitespace-nowrap">
                  <SortToggleHeader label="Date" sortKey="date" defaultDir="desc" />
                </th>
                <Th right>Action</Th>
              </tr>
            </thead>
            <tbody>
              {withUrls.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper/60 transition-colors">
                  <Td>
                    <div className="flex items-center gap-2.5">
                      <FileIcon className="w-4 h-4 text-ink-faint shrink-0" />
                      <span className="truncate max-w-[220px]" title={r.original_filename ?? undefined}>
                        {r.original_filename || "scan"}
                      </span>
                    </div>
                  </Td>
                  <Td>
                    <Link href={`/orders/${r.id}`} className="font-mono hover:text-teal transition-colors">
                      {r.form_no || "—"}
                    </Link>
                  </Td>
                  <Td><CustomerLink name={r.customer_name} email={r.email} customerId={r.customer_id} /></Td>
                  <Td>{r.uploader_id ? (uploaderMap.get(r.uploader_id) ?? "—") : "—"}</Td>
                  <Td mono>{fmtDate(r.created_at)}</Td>
                  <Td right>
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noreferrer" className="text-teal text-xs font-medium hover:underline">
                        View
                      </a>
                    ) : (
                      <span className="text-ink-faint text-xs">—</span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`eyebrow px-4 py-3 font-normal text-left ${right ? "text-right" : ""}`}>{children}</th>;
}
function Td({ children, mono, right }: { children: React.ReactNode; mono?: boolean; right?: boolean }) {
  return <td className={`px-4 py-3 ${mono ? "font-mono" : ""} ${right ? "text-right" : ""}`}>{children}</td>;
}
