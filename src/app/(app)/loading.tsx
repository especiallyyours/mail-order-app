import { PageHeaderSkeleton, StatRowSkeleton, TableSkeleton, CardSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-6">
      <PageHeaderSkeleton />
      <StatRowSkeleton />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2"><TableSkeleton rows={6} cols={5} /></div>
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => <CardSkeleton key={i} lines={1} />)}
        </div>
      </div>
    </div>
  );
}
