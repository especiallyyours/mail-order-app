export function Bar({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-line ${className ?? "h-4 w-full"}`} />;
}

export function StatRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
          <Bar className="h-7 w-12 mb-2" />
          <Bar className="h-3 w-16" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
      <div className="border-b border-line bg-paper/60 px-4 py-3 flex gap-6">
        {Array.from({ length: cols }).map((_, i) => (
          <Bar key={i} className="h-3 w-16" />
        ))}
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="px-4 py-3 flex gap-6 items-center">
            {Array.from({ length: cols }).map((_, c) => (
              <Bar key={c} className={`h-3.5 ${c === 0 ? "w-20" : "w-24"}`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4 space-y-3">
      {Array.from({ length: lines }).map((_, i) => (
        <Bar key={i} className="h-3.5 w-full" />
      ))}
    </div>
  );
}

export function PageHeaderSkeleton() {
  return (
    <div className="mb-6">
      <Bar className="h-3 w-16 mb-2" />
      <Bar className="h-7 w-48" />
    </div>
  );
}
