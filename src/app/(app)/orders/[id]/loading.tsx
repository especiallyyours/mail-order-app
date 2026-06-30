import { Bar, CardSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5">
      <Bar className="h-3 w-24 mb-5" />
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <div className="rounded-xl border border-line bg-surface h-[55vh] lg:h-[calc(100vh-140px)] animate-pulse" />
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} lines={3} />)}
        </div>
      </div>
    </div>
  );
}
