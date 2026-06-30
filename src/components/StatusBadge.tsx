import { ENCASHMENT_META, ORDER_META, REFUND_META } from "@/lib/format";
import type { EncashmentStatus, OrderStatus, RefundStatus } from "@/lib/types";

export function EncashmentBadge({ status }: { status: EncashmentStatus }) {
  const m = ENCASHMENT_META[status] ?? ENCASHMENT_META.pending;
  return <Badge label={m.label} className={m.className} />;
}

export function OrderBadge({ status }: { status: OrderStatus }) {
  const m = ORDER_META[status] ?? ORDER_META.pending;
  return <Badge label={m.label} className={m.className} />;
}

export function RefundBadge({ status }: { status: RefundStatus }) {
  const m = REFUND_META[status] ?? REFUND_META.pending;
  return <Badge label={m.label} className={m.className} />;
}

function Badge({ label, className }: { label: string; className: string }) {
  return (
    <span className={`inline-flex items-center font-mono text-[0.65rem] uppercase tracking-wide px-2 py-0.5 rounded whitespace-nowrap ${className}`}>
      {label}
    </span>
  );
}
