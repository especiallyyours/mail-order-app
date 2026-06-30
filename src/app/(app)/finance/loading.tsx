import { PageHeaderSkeleton, StatRowSkeleton, TableSkeleton, Bar } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-5xl px-5 py-6">
      <PageHeaderSkeleton />
      <StatRowSkeleton count={3} />
      <Bar className="h-4 w-32 mb-3" />
      <div className="mb-10"><TableSkeleton rows={4} cols={6} /></div>
      <Bar className="h-4 w-20 mb-3" />
      <TableSkeleton rows={4} cols={6} />
    </div>
  );
}
