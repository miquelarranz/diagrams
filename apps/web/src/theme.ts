import { useSyncExternalStore } from "react";

const KEY = "diagrams_theme";

export type ThemePreference = "light" | "dark" | "system";

const QUERY = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();
let media: MediaQueryList | null = null;

function systemDark(): boolean {
  return typeof matchMedia === "function" && matchMedia(QUERY).matches;
}

export function readPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // storage unavailable: follow the system
  }
  return "system";
}

function isDark(pref: ThemePreference): boolean {
  return pref === "system" ? systemDark() : pref === "dark";
}

function apply() {
  document.documentElement.classList.toggle("dark", isDark(readPreference()));
  for (const l of listeners) l();
}

/** Applies the stored choice to <html>; call once at startup (safe to repeat). */
export function applyTheme() {
  apply();
}

export function setPreference(pref: ThemePreference) {
  try {
    if (pref === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    // not persisted, still applied
  }
  apply();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0 && typeof matchMedia === "function") {
    media = matchMedia(QUERY);
    media.addEventListener?.("change", apply);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      media?.removeEventListener?.("change", apply);
      media = null;
    }
  };
}

/**
 * Appearance: light, dark or system (follows the OS live). Dark mode is a `.dark` class on <html>;
 * the choice is remembered in localStorage (`system` = nothing stored).
 */
export function useTheme() {
  const preference = useSyncExternalStore(subscribe, readPreference, () => "system" as const);
  const dark = useSyncExternalStore(
    subscribe,
    () => isDark(readPreference()),
    () => false,
  );
  // Keep <html> in step even if nothing triggered `apply` yet (first mount).
  if (document.documentElement.classList.contains("dark") !== dark) {
    document.documentElement.classList.toggle("dark", dark);
  }
  return {
    preference,
    dark,
    setPreference,
    /** Switch between light and dark, whatever is showing now. */
    toggle: () => setPreference(dark ? "light" : "dark"),
  };
}
