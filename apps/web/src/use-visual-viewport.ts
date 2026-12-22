import { useEffect, useState } from "react";

/**
 * Where the part of the page left visible by the on-screen keyboard is. `dvh` does not shrink for
 * the keyboard on iOS, so only the visual viewport knows. Null when off or unsupported.
 */
export function useVisualViewport(enabled: boolean): { top: number; height: number } | null {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !viewport) return;
    const update = () => setBox({ top: viewport.offsetTop, height: viewport.height });
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      setBox(null);
    };
  }, [enabled]);
  return box;
}
