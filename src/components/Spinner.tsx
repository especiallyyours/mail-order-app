export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={`inline-block spinner-ring text-white ${className ?? "w-3.5 h-3.5"}`}
      aria-hidden
    />
  );
}
