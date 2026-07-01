import { Uploader } from "@/components/Uploader";
import { ImportButton } from "@/components/ImportButton";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { hasRole } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function NewOrderPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user!.id).single();
  const roles = profile?.role ?? ["uploader"];
  const canUpload = hasRole(roles, "uploader");

  return (
    <div className="mx-auto max-w-xl px-5 py-8">
      <Link href="/orders" className="eyebrow hover:text-ink transition-colors">← Orders</Link>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-2 mb-8">
        New Mail Order
      </h1>

      {canUpload ? (
        <div className="space-y-6">
          <div className="rounded-xl border border-line bg-surface p-6 shadow-card">
            <h2 className="font-[family-name:var(--font-display)] font-semibold mb-1">Upload a scan</h2>
            <p className="text-sm text-ink-soft mb-4">PDF or image of the physical mail order form.</p>
            <Uploader />
          </div>

          <div className="rounded-xl border border-line bg-surface p-6 shadow-card">
            <h2 className="font-[family-name:var(--font-display)] font-semibold mb-1">Import from Excel</h2>
            <p className="text-sm text-ink-soft mb-4">
              Upload a spreadsheet (.xlsx) to import multiple orders at once.
              Each row becomes one order.
            </p>
            <ImportButton />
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
