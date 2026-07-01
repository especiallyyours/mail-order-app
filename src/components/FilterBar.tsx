"use client";

import { useRouter, usePathname } from "next/navigation";

export type FilterOption = { value: string; label: string };
export type FilterDef = { key: string; label: string; options: FilterOption[] };

export function FilterBar({
  filters,
  params,
  searchPlaceholder,
}: {
  filters: FilterDef[];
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
