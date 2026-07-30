"use client";

import { useRouter, usePathname } from "next/navigation";
import { useTransition } from "react";

export type FilterOption = { value: string; label: string };
export type FilterDef = { key: string; label: string; options: FilterOption[] };

export function FilterBar({
  filters,
  params,
  searchPlaceholder,
  dateRange,
}: {
  filters: FilterDef[];
  params: Record<string, string | undefined>;
  searchPlaceholder?: string;
  dateRange?: { fromKey: string; toKey: string; label: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  // A filter/search change re-runs the page's server queries over the same
  // route — Next.js doesn't reliably show the route's loading.tsx skeleton
  // for a searchParams-only navigation, so without this the screen just sat
  // there with no feedback until the new rows arrived (the "feels frozen"
  // complaint, distinct from how long the fetch itself takes).
  const [isPending, startTransition] = useTransition();

  function navigate(next: Record<string, string | undefined>) {
    const merged = { ...params, ...next };
    const usp = new URLSearchParams();
    for (const [k, v] of Object.entries(merged)) {
      if (v) usp.set(k, v);
    }
    const qs = usp.toString();
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname);
    });
  }

  const hasActive = Object.values(params).some(Boolean);

  return (
    <div className={`flex flex-wrap items-center gap-2 mb-4 transition-opacity ${isPending ? "opacity-60" : ""}`}>
      {searchPlaceholder && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const input = e.currentTarget.elements.namedItem("q") as HTMLInputElement;
            navigate({ q: input.value.trim() || undefined });
          }}
          className="flex-1 min-w-[180px] max-w-xs"
        >
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder={searchPlaceholder}
            className="w-full rounded-md border border-line-strong bg-paper/60 px-3 py-1.5 text-sm placeholder:text-ink-faint focus:bg-surface transition-colors"
          />
        </form>
      )}
      {filters.map((f) => (
        <select
          key={f.key}
          value={params[f.key] ?? ""}
          onChange={(e) => navigate({ [f.key]: e.target.value || undefined })}
          disabled={isPending}
          className="rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink-soft disabled:opacity-60"
        >
          <option value="">{f.label}: All</option>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      ))}
      {dateRange && (
        <label className="flex items-center gap-1.5 text-sm text-ink-soft">
          {dateRange.label}
          <input
            type="date"
            value={params[dateRange.fromKey] ?? ""}
            onChange={(e) => navigate({ [dateRange.fromKey]: e.target.value || undefined })}
            disabled={isPending}
            className="rounded-md border border-line-strong bg-surface px-2 py-1.5 text-sm text-ink-soft disabled:opacity-60"
          />
          <span className="text-ink-faint">–</span>
          <input
            type="date"
            value={params[dateRange.toKey] ?? ""}
            onChange={(e) => navigate({ [dateRange.toKey]: e.target.value || undefined })}
            disabled={isPending}
            className="rounded-md border border-line-strong bg-surface px-2 py-1.5 text-sm text-ink-soft disabled:opacity-60"
          />
        </label>
      )}
      {hasActive && (
        <button
          type="button"
          onClick={() => navigate(Object.fromEntries(Object.keys(params).map((k) => [k, undefined])))}
          disabled={isPending}
          className="text-xs font-medium text-teal hover:underline disabled:opacity-60"
        >
          Clear filters
        </button>
      )}
      {isPending && <span className="eyebrow text-teal">Updating…</span>}
    </div>
  );
}
