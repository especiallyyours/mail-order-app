"use client";

import { useRouter, usePathname } from "next/navigation";

export type FilterOption = { value: string; label: string };
export type FilterDef = { key: string; label: string; options: FilterOption[] };
// Renders as a from/to pair of date inputs, writing `${key}_from`/`${key}_to`
// — kept as its own prop rather than folding into FilterDef since a date
// range needs two URL params instead of one select value.
export type DateFilterDef = { key: string; label: string };

export function FilterBar({
  filters,
  dateFilters,
  params,
  searchPlaceholder,
}: {
  filters: FilterDef[];
  dateFilters?: DateFilterDef[];
  params: Record<string, string | undefined>;
  searchPlaceholder?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();

  function navigate(next: Record<string, string | undefined>) {
    const merged = { ...params, ...next };
    const usp = new URLSearchParams();
    for (const [k, v] of Object.entries(merged)) {
      if (v) usp.set(k, v);
    }
    const qs = usp.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  const hasActive = Object.values(params).some(Boolean);

  return (
    <div className="flex flex-wrap items-center gap-2 mb-4">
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
          className="rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink-soft"
        >
          <option value="">{f.label}: All</option>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      ))}
      {(dateFilters ?? []).map((f) => (
        <div key={f.key} className="flex items-center gap-1.5">
          <span className="text-xs text-ink-faint">{f.label}</span>
          <input
            type="date"
            value={params[`${f.key}_from`] ?? ""}
            onChange={(e) => navigate({ [`${f.key}_from`]: e.target.value || undefined })}
            className="rounded-md border border-line-strong bg-surface px-2 py-1.5 text-sm font-mono text-ink-soft"
          />
          <span className="text-xs text-ink-faint">–</span>
          <input
            type="date"
            value={params[`${f.key}_to`] ?? ""}
            onChange={(e) => navigate({ [`${f.key}_to`]: e.target.value || undefined })}
            className="rounded-md border border-line-strong bg-surface px-2 py-1.5 text-sm font-mono text-ink-soft"
          />
        </div>
      ))}
      {hasActive && (
        <button
          type="button"
          onClick={() => navigate(Object.fromEntries(Object.keys(params).map((k) => [k, undefined])))}
          className="text-xs font-medium text-teal hover:underline"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
