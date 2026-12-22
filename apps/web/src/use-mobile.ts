import { useSyncExternalStore } from "react";

/** Below Tailwind's `md` breakpoint (768 px), the same line the `max-md:` classes use. */
export const MOBILE_QUERY = "(max-width: 767.98px)";

/** A phone held sideways: wider than the breakpoint, but too short for the desktop editor. */
export const SHORT_TOUCH_QUERY = "(pointer: coarse) and (max-height: 500px)";

/** A finger rather than a mouse: there is an on-screen keyboard to help with. */
export const TOUCH_QUERY = "(pointer: coarse)";

const media = (query: string) => (typeof matchMedia === "function" ? matchMedia(query) : null);

const subscribeTo = (query: string) => (onChange: () => void) => {
  const list = media(query);
  list?.addEventListener("change", onChange);
  return () => list?.removeEventListener("change", onChange);
};
const subscribeMobile = subscribeTo(MOBILE_QUERY);
const subscribeShortTouch = subscribeTo(SHORT_TOUCH_QUERY);
const subscribeTouch = subscribeTo(TOUCH_QUERY);

export function useIsTouch(): boolean {
  return useSyncExternalStore(subscribeTouch, () => media(TOUCH_QUERY)?.matches ?? false);
}

export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribeMobile, () => media(MOBILE_QUERY)?.matches ?? false);
}

export function useIsShortTouch(): boolean {
  return useSyncExternalStore(
    subscribeShortTouch,
    () => media(SHORT_TOUCH_QUERY)?.matches ?? false,
  );
}

/** Whether the diagram editor shows the diagram first, with the source in a sheet: on any phone. */
export function useSheetEditor(): boolean {
  const mobile = useIsMobile();
  const short = useIsShortTouch();
  return mobile || short;
}
