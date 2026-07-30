import Link from "next/link";
import { ArrowUpRightIcon } from "@/components/shell/icons";

// Shared stat-tile used across the dashboards — previously duplicated
// (slightly differently) in DefaultDashboard.tsx, ApproverDashboard.tsx, and
// finance/page.tsx. This is the canonical version; `value` accepts a
// pre-formatted string (e.g. money()) as well as a raw count.
export function StatCard({
  label, value, accent, href, icon: Icon, trend, filled,
}: {
  label: string; value: number | string; accent?: "warn" | "ok"; href: string;
  icon: (p: { className?: string }) => React.ReactElement; trend?: string; filled?: boolean;
}) {
  const valueColor = filled ? "text-white" : accent === "warn" ? "text-marigold" : accent === "ok" ? "text-verified" : "text-ink";
  return (
    <Link
      href={href}
      className={`rounded-xl border p-4 shadow-card hover:border-line-strong transition-colors block ${
        filled ? "bg-teal border-teal text-white" : "bg-surface border-line"
      }`}
    >
      <div className="flex items-start justify-between mb-3">
        <span className={`w-9 h-9 rounded-lg grid place-items-center ${filled ? "bg-white/15" : "bg-teal-tint"}`}>
          <Icon className={`w-[18px] h-[18px] ${filled ? "text-white" : "text-ink"}`} />
        </span>
        <ArrowUpRightIcon className={`w-4 h-4 ${filled ? "text-white/70" : "text-ink-faint"}`} />
      </div>
      <div className={`font-mono text-2xl font-semibold ${valueColor}`}>{value}</div>
      <div className={`eyebrow mt-1 ${filled ? "text-white/70" : ""}`}>{label}</div>
      {trend && <div className={`text-xs mt-1 ${filled ? "text-white/80" : "text-ink-faint"}`}>{trend}</div>}
    </Link>
  );
}
