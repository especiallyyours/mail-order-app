import { Bar, TableSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-6">
      <Bar className="h-3 w-20 mb-2" />
      <div className="flex items-center justify-between mb-8">
        <div>
          <Bar className="h-7 w-48 mb-2" />
          <Bar className="h-3.5 w-32" />
        </div>
        <div className="flex gap-3">
          <Bar className="h-12 w-20" />
          <Bar className="h-12 w-20" />
        </div>
      </div>
      <div className="space-y-8">
        <div><Bar className="h-4 w-20 mb-3" /><TableSkeleton rows={3} cols={5} /></div>
        <div><Bar className="h-4 w-24 mb-3" /><TableSkeleton rows={2} cols={4} /></div>
      </div>
    </div>
  );
}
