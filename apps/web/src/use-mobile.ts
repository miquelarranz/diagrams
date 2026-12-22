import { useSyncExternalStore } from "react";

/** Below Tailwind's `md` breakpoint (768 px), the same line the `max-md:` classes use. */
export const MOBILE_QUERY = "(max-width: 767.98px)";

const media = () => (typeof matchMedia === "function" ? matchMedia(MOBILE_QUERY) : null);

function subscribe(onChange: () => void) {
  const list = media();
  list?.addEventListener("change", onChange);
  return () => list?.removeEventListener("change", onChange);
}

export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribe, () => media()?.matches ?? false);
}
