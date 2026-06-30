import { Bar, TableSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-6">
      <Bar className="h-3 w-16 mb-2" />
      <div className="flex items-center justify-between mb-6">
        <Bar className="h-7 w-40" />
        <div className="flex gap-3">
          <Bar className="h-12 w-24" />
          <Bar className="h-12 w-24" />
          <Bar className="h-12 w-24" />
        </div>
      </div>
      <TableSkeleton rows={6} cols={6} />
    </div>
  );
}
