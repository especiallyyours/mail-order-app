"use client";

export function ScanViewer({
  url,
  mimeType,
}: {
  url: string | null;
  mimeType: string;
}) {
  if (!url) {
    return (
      <div className="grid place-items-center h-full text-ink-faint text-sm p-8 text-center">
        The original scan link has expired. Reload the page to view it again.
      </div>
    );
  }

  const isPdf = mimeType === "application/pdf";

  return (
    <div className="relative h-full bg-[#2a2a28]">
      {isPdf ? (
        // <iframe> instead of <object>/<embed> — some ad-blockers, antivirus
        // browser extensions, and corporate security policies specifically
        // block <object>/<embed> as legacy plugin content (their old Flash/Java
        // attack surface) while leaving iframes and direct links alone. A
        // teammate hit exactly this: the direct file URL worked, the <object>
        // embed didn't.
        <iframe src={url} title="Scanned order form" className="w-full h-full border-0" />
      ) : (
        <div className="h-full overflow-auto p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt="Scanned order form"
            className="max-w-full mx-auto rounded shadow-lg"
          />
        </div>
      )}

      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="absolute top-3 right-3 font-mono text-[0.65rem] uppercase tracking-wide bg-black/55 text-white px-2 py-1 rounded hover:bg-black/75 transition-colors"
      >
        Open original ↗
      </a>
    </div>
  );
}
