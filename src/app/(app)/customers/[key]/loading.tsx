import { Bar, TableSkeleton, CardSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">
      <Bar className="h-3 w-20 mb-4" />
      <div className="grid grid-cols-[320px_1fr] gap-[22px] max-[900px]:grid-cols-1">
        <div className="space-y-6">
          <div className="rounded-xl border border-line bg-surface shadow-card p-5">
            <div className="flex items-center gap-3">
              <Bar className="h-14 w-14 rounded-full shrink-0" />
              <div className="flex-1">
                <Bar className="h-5 w-32 mb-2" />
                <Bar className="h-3.5 w-24" />
              </div>
            </div>
            <div className="border-t border-line mt-4 pt-4">
              <Bar className="h-8 w-full" />
            </div>
          </div>
          <CardSkeleton lines={6} />
          <CardSkeleton lines={3} />
        </div>
        <div className="space-y-6">
          <div>
            <Bar className="h-4 w-24 mb-3" />
            <TableSkeleton rows={3} cols={5} />
          </div>
          <div>
            <Bar className="h-4 w-20 mb-3" />
            <TableSkeleton rows={2} cols={6} />
          </div>
          <div>
            <Bar className="h-4 w-28 mb-3" />
            <TableSkeleton rows={2} cols={4} />
          </div>
        </div>
      </div>
    </div>
  );
}
