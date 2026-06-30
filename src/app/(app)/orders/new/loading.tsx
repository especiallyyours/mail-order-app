import { Bar, CardSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-xl px-5 py-12">
      <Bar className="h-3 w-20 mb-2" />
      <Bar className="h-7 w-48 mb-8" />
      <div className="space-y-6">
        <CardSkeleton lines={4} />
        <CardSkeleton lines={4} />
      </div>
    </div>
  );
}
