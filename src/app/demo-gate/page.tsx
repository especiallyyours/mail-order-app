import { Brand } from "@/components/Brand";

export default async function DemoGatePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <div className="min-h-screen grid place-items-center p-6 bg-paper">
      <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-8 shadow-card">
        <div className="mb-6">
          <Brand size="md" tagline={false} />
        </div>
        <p className="eyebrow">Private Preview</p>
        <h1 className="font-[family-name:var(--font-display)] text-xl font-semibold mt-1 mb-5">
          Enter the access code
        </h1>
        <form action="/api/demo-gate" method="post" className="space-y-3">
          <input
            type="password"
            name="password"
            autoFocus
            placeholder="Access code"
            className="w-full rounded-md border border-line-strong bg-paper/60 px-3 py-2 text-sm focus:bg-surface transition-colors"
          />
          {error && (
            <p className="text-sm text-postal">That code didn&rsquo;t work — try again.</p>
          )}
          <button
            type="submit"
            className="w-full rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover transition-colors"
          >
            Continue
          </button>
        </form>
      </div>
    </div>
  );
}
