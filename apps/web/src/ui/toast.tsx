import * as ToastPrimitive from "@radix-ui/react-toast";
import { createContext, type ReactNode, useCallback, useContext, useState } from "react";
import { Icon } from "./icon";

type ToastItem = { id: number; message: string; tone: "info" | "error" };
type Notify = (message: string, tone?: ToastItem["tone"]) => void;

const ToastContext = createContext<Notify>(() => {});

/** `useToast()` returns `notify(message, tone?)`. Mount `ToastHost` once around the app. */
export const useToast = () => useContext(ToastContext);

export const TOAST_DURATION_MS = 5000;

export function ToastHost({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const notify = useCallback<Notify>((message, tone = "info") => {
    setItems((current) => [...current, { id: Date.now() + Math.random(), message, tone }]);
  }, []);
  const remove = (id: number) => setItems((current) => current.filter((t) => t.id !== id));

  return (
    <ToastContext.Provider value={notify}>
      <ToastPrimitive.Provider duration={TOAST_DURATION_MS} label="Notification">
        {children}
        {items.map((t) => (
          <ToastPrimitive.Root
            key={t.id}
            type={t.tone === "error" ? "foreground" : "background"}
            onOpenChange={(open) => !open && remove(t.id)}
            className="flex items-start gap-3 rounded-menu border border-line bg-card px-4 py-3 text-[13px] text-ink shadow-menu"
          >
            <ToastPrimitive.Description className={t.tone === "error" ? "text-danger" : ""}>
              {t.message}
            </ToastPrimitive.Description>
            <ToastPrimitive.Close
              aria-label="Dismiss"
              className="ml-auto text-muted hover:text-ink"
            >
              <Icon name="x" size={14} />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        ))}
        <ToastPrimitive.Viewport className="fixed bottom-4 right-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 outline-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}
