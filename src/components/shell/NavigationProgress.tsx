"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// A slim top-of-page progress bar for client-side navigation. Every route
// already has a loading.tsx skeleton, but there's a beat between "user
// clicked a link" and "the new route's skeleton is on screen" where nothing
// visibly responds to the click — this fills that gap so every navigation
// feels instant, not just the ones with a fast server response.
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const [pct, setPct] = useState(0);
  const safetyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = `${pathname}?${searchParams.toString()}`;
  const prevKey = useRef(key);
  const pending = useRef(false);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement)?.closest?.("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || !href.startsWith("/") || anchor.hasAttribute("download") || anchor.target === "_blank") return;
      if (href === pathname + (searchParams.toString() ? `?${searchParams.toString()}` : "")) return;

      pending.current = true;
      setVisible(true);
      setPct(20);
      // Ease toward (not to) completion — the remaining stretch only
      // finishes once the target route actually commits, below.
      requestAnimationFrame(() => setPct(72));
      if (safetyTimer.current) clearTimeout(safetyTimer.current);
      safetyTimer.current = setTimeout(() => {
        pending.current = false;
        setVisible(false);
        setPct(0);
      }, 8000);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [pathname, searchParams]);

  useEffect(() => {
    if (prevKey.current === key || !pending.current) {
      prevKey.current = key;
      return;
    }
    prevKey.current = key;
    pending.current = false;
    if (safetyTimer.current) clearTimeout(safetyTimer.current);
    setPct(100);
    const hide = setTimeout(() => { setVisible(false); setPct(0); }, 200);
    return () => clearTimeout(hide);
  }, [key]);

  if (!visible) return null;
  return (
    <div className="fixed top-0 left-0 right-0 z-[9999] h-[3px] pointer-events-none">
      <div
        className="h-full bg-teal shadow-[0_0_8px_var(--teal)] transition-[width] duration-300 ease-out"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
