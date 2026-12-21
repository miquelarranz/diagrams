import { createContext, useContext, useEffect } from "react";

/** Lets a page tell the shell it holds unsaved edits, so leaving it can ask first. */
export const UnsavedContext = createContext<(dirty: boolean) => void>(() => {});

/** Reports `dirty` to the shell while mounted; also warns on tab close or reload. */
export function useUnsavedGuard(dirty: boolean) {
  const setDirty = useContext(UnsavedContext);
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [dirty]);
}
