import { Uploader } from "@/components/Uploader";
import { ImportButton } from "@/components/ImportButton";
import Link from "next/link";

export default function NewOrderPage() {
  return (
    <div className="mx-auto max-w-xl px-5 py-12">
      <Link href="/orders" className="eyebrow hover:text-ink transition-colors">← Orders</Link>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-2 mb-8">
        New Mail Order
      </h1>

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
    </div>
  );
}
