import Link from "next/link";
import type { createClient } from "@/lib/supabase/server";
import { timeAgo } from "@/lib/format";

// Visible to every role on the dashboard — a bulk import affects everyone's
// queues, so everyone should see it happened, not just the uploader.
export async function RecentImportBanner({
  supabase,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
}) {
  const since = new Date();
  since.setHours(since.getHours() - 24);
  const { data: batch } = await supabase
    .from("import_batches")
    .select("id, filename, imported_by, row_count, skipped_count, imported_at")
    .is("undone_at", null)
    .gte("imported_at", since.toISOString())
    .order("imported_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!batch) return null;

  let importedByName = "Someone";
  if (batch.imported_by) {
    const { data: person } = await supabase
      .from("profiles").select("full_name, email").eq("id", batch.imported_by).single();
    importedByName = person?.full_name || person?.email || "Someone";
  }

  return (
    <div className="mb-6 rounded-lg border border-teal/30 bg-teal-tint px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
      <p className="text-sm text-ink">
        <span className="font-medium">{batch.row_count} order{batch.row_count === 1 ? "" : "s"}</span> imported from &ldquo;{batch.filename}&rdquo; by {importedByName}, {timeAgo(batch.imported_at)}.
        {batch.skipped_count > 0 && <span className="text-ink-soft"> {batch.skipped_count} row{batch.skipped_count === 1 ? "" : "s"} skipped.</span>}
      </p>
      <Link href="/orders/new" className="text-xs font-medium text-teal hover:underline shrink-0">
        View / Undo →
      </Link>
    </div>
  );
}
