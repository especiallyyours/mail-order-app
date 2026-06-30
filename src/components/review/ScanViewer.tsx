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
        <object data={url} type="application/pdf" className="w-full h-full">
          <div className="grid place-items-center h-full text-white/80 text-sm p-8 text-center">
            Your browser can&apos;t display the PDF inline.
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="underline ml-1"
            >
              Open the scan in a new tab
            </a>
          </div>
        </object>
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
