"use client";

import { useMemo, useState } from "react";
import { money } from "@/lib/format";

type Grouping = "day" | "week" | "month";

type RefundRow = {
  refund_amount: number | null;
  refund_status: string | null;
  date_refund_issued: string | null;
};

const GROUPINGS: { key: Grouping; label: string }[] = [
  { key: "day", label: "Day" },
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
];

// Bare "YYYY-MM-DD" dates parse as UTC midnight — same pitfall called out in
// lib/format.ts. Grouping only cares about the calendar date, so pull the
// pieces straight out of the string instead of round-tripping through Date.
function dateParts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { y, m, d };
}

function startOfWeek(y: number, m: number, d: number): { y: number; m: number; d: number } {
  // UTC noon avoids any DST edge case shifting the weekday.
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  const dow = dt.getUTCDay(); // 0 = Sunday
  dt.setUTCDate(dt.getUTCDate() - dow);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

function groupKeyAndLabel(iso: string, grouping: Grouping): { key: string; label: string; sortDate: string } {
  const { y, m, d } = dateParts(iso);
  if (grouping === "day") {
    const key = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const label = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
      month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
    });
    return { key, label, sortDate: key };
  }
  if (grouping === "week") {
    const ws = startOfWeek(y, m, d);
    const key = `${ws.y}-${String(ws.m).padStart(2, "0")}-${String(ws.d).padStart(2, "0")}`;
    const label = `Week of ${new Date(Date.UTC(ws.y, ws.m - 1, ws.d)).toLocaleDateString("en-US", {
      month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
    })}`;
    return { key, label, sortDate: key };
  }
  const key = `${y}-${String(m).padStart(2, "0")}`;
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
    month: "long", year: "numeric", timeZone: "UTC",
  });
  return { key, label, sortDate: `${key}-01` };
}

export function RefundsTrend({ refunds }: { refunds: RefundRow[] }) {
  const [grouping, setGrouping] = useState<Grouping>("month");

  const groups = useMemo(() => {
    const map = new Map<string, { label: string; sortDate: string; count: number; total: number; issuedCount: number }>();
    for (const r of refunds) {
      if (!r.date_refund_issued) continue;
      const { key, label, sortDate } = groupKeyAndLabel(r.date_refund_issued, grouping);
      const entry = map.get(key) ?? { label, sortDate, count: 0, total: 0, issuedCount: 0 };
      entry.count += 1;
      entry.total += r.refund_amount ?? 0;
      if (r.refund_status === "issued" || r.refund_status === "claimed") entry.issuedCount += 1;
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.sortDate.localeCompare(a.sortDate));
  }, [refunds, grouping]);

  const notYetIssued = refunds.filter((r) => !r.date_refund_issued).length;

  return (
    <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card mb-4">
      <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-paper/60">
        <p className="eyebrow">Refunds Over Time</p>
        <div className="flex gap-1">
          {GROUPINGS.map((g) => (
            <button
              key={g.key}
              onClick={() => setGrouping(g.key)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                grouping === g.key
                  ? "bg-ink text-paper"
                  : "text-ink-soft hover:bg-line"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {groups.length === 0 ? (
        <p className="text-sm text-ink-faint px-4 py-6 text-center">No refunds issued yet.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className="eyebrow px-4 py-2.5 font-normal text-left">
                {grouping === "day" ? "Date" : grouping === "week" ? "Week" : "Month"}
              </th>
              <th className="eyebrow px-4 py-2.5 font-normal text-right">Refunds</th>
              <th className="eyebrow px-4 py-2.5 font-normal text-right">Total Amount</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.sortDate} className="border-b border-line last:border-0 hover:bg-paper/60 transition-colors">
                <td className="px-4 py-2.5">{g.label}</td>
                <td className="px-4 py-2.5 text-right font-mono">{g.count}</td>
                <td className="px-4 py-2.5 text-right font-mono">{money(g.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {notYetIssued > 0 && (
        <p className="text-xs text-ink-faint px-4 py-2 border-t border-line bg-paper/40">
          {notYetIssued} refund{notYetIssued === 1 ? "" : "s"} not yet issued — excluded until a date is recorded.
        </p>
      )}
    </div>
  );
}
