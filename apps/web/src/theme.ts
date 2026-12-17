import { useCallback, useState } from "react";

const KEY = "diagrams_theme";

function initial(): boolean {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return saved === "dark";
  } catch {
    // storage unavailable: fall through to the system preference
  }
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Dark mode is a `.dark` class on <html>, remembered in localStorage. */
export function useTheme() {
  const [dark, setDark] = useState(() => {
    const d = initial();
    document.documentElement.classList.toggle("dark", d);
    return d;
  });
  const toggle = useCallback(() => {
    setDark((d) => {
      const next = !d;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem(KEY, next ? "dark" : "light");
      } catch {
        // not persisted, still applied
      }
      return next;
    });
  }, []);
  return { dark, toggle };
}
