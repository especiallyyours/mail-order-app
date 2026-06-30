import { PageHeaderSkeleton, TableSkeleton, Bar } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-6">
      <PageHeaderSkeleton />
      <div className="space-y-8">
        <div><Bar className="h-4 w-40 mb-3" /><TableSkeleton rows={3} cols={6} /></div>
        <div><Bar className="h-4 w-56 mb-3" /><TableSkeleton rows={2} cols={5} /></div>
      </div>
    </div>
  );
}
