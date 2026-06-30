import Image from "next/image";

// If you drop the real logo file into /public, set LOGO_SRC to its path
// (e.g. "/especially-yours.svg") and it will replace the typeset wordmark.
const LOGO_SRC: string | null = null;
const LOGO_W = 200;
const LOGO_H = 34;

const WORD_SIZE = {
  sm: "text-[0.95rem]",
  md: "text-[1.15rem]",
  lg: "text-[1.7rem]",
  xl: "text-[2.4rem]",
};

const SUB_SIZE = {
  sm: "text-[0.5rem]",
  md: "text-[0.55rem]",
  lg: "text-[0.62rem]",
  xl: "text-[0.7rem]",
};

/**
 * The Especially Yours wordmark. Reproduces the engraved Roman-capitals logo
 * in Cinzel (a Trajan-style face). `tone="light"` for dark backgrounds.
 */
export function Brand({
  size = "md",
  tagline = true,
  tone = "ink",
}: {
  size?: keyof typeof WORD_SIZE;
  tagline?: boolean;
  tone?: "ink" | "light";
}) {
  if (LOGO_SRC) {
    return (
      <Image
        src={LOGO_SRC}
        alt="Especially Yours"
        width={LOGO_W}
        height={LOGO_H}
        priority
        className="h-7 w-auto sm:h-8"
      />
    );
  }

  const word = tone === "light" ? "text-[#f4f1ea]" : "text-ink";
  const sub = tone === "light" ? "text-white/55" : "text-ink-faint";

  return (
    <span className="inline-flex flex-col leading-none">
      <span
        className={`font-[family-name:var(--font-logo)] font-semibold tracking-[0.13em] ${WORD_SIZE[size]} ${word}`}
      >
        ESPECIALLY YOURS
        <sup className="tracking-normal text-[0.5em] align-super ml-0.5">®</sup>
      </span>
      {tagline && (
        <span
          className={`font-mono uppercase tracking-[0.22em] mt-1.5 ${SUB_SIZE[size]} ${sub}`}
        >
          Mail Order Desk
        </span>
      )}
    </span>
  );
}
