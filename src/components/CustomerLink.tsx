import Link from "next/link";

export function CustomerLink({
  name,
  email,
  id,
  className,
}: {
  name: string | null;
  email?: string | null;
  id: string;
  className?: string;
}) {
  if (!name && !email) return <span className="text-ink-faint">—</span>;
  const key = (email || name || id).toLowerCase();
  return (
    <Link href={`/customers/${encodeURIComponent(key)}`} className={className ?? "font-medium hover:text-teal transition-colors"}>
      {name || email}
    </Link>
  );
}
