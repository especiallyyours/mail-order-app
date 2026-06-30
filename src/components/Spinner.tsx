export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={`inline-block rounded-full border-2 border-white/30 border-t-white animate-spin ${className ?? "w-3.5 h-3.5"}`}
      aria-hidden
    />
  );
}
