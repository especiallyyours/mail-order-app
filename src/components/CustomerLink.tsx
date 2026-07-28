import Link from "next/link";

export function CustomerLink({
  name,
  email,
  customerId,
  className,
}: {
  name: string | null;
  email?: string | null;
  customerId: string | null;
  className?: string;
}) {
  if (!name && !email) return <span className="text-ink-faint">—</span>;
  if (!customerId) return <span>{name || email}</span>;
  return (
    <Link href={`/customers/${customerId}`} className={className ?? "font-medium hover:text-teal transition-colors"}>
      {name || email}
    </Link>
  );
}
