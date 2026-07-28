"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";

// Generic version of the Form No sort toggle in OrdersTable — a column
// header that flips asc/desc on click and resets pagination, driven by
// `sort`/`dir` query params so the current sort survives navigation/refresh.
export function SortToggleHeader({
  label,
  sortKey,
  defaultDir = "desc",
}: {
  label: string;
  sortKey: string;
  defaultDir?: "asc" | "desc";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const activeSort = searchParams.get("sort") ?? sortKey;
  const activeDir = searchParams.get("dir") ?? defaultDir;

  function toggle() {
    const nextDir = activeSort === sortKey && activeDir === "asc" ? "desc" : "asc";
    const usp = new URLSearchParams(searchParams.toString());
    usp.set("sort", sortKey);
    usp.set("dir", nextDir);
    usp.delete("page");
    router.push(`${pathname}?${usp.toString()}`);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="inline-flex items-center gap-1 hover:text-ink transition-colors"
    >
      {label}
      <span className={`text-[0.6rem] leading-none ${activeSort === sortKey ? "text-ink" : "text-ink-faint"}`}>
        {activeSort === sortKey ? (activeDir === "asc" ? "▲" : "▼") : "↕"}
      </span>
    </button>
  );
}
