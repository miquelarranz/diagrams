import * as DialogPrimitive from "@radix-ui/react-dialog";
import type { ReactNode, RefObject } from "react";

/**
 * A modal panel on the left edge. Focus is trapped, Escape and a scrim tap close it, and focus
 * returns to `returnFocus` unless something else (a dialog, the search field) has taken it.
 */
export function Drawer({
  open,
  onOpenChange,
  title,
  returnFocus,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The dialog's accessible name; not shown. */
  title: string;
  returnFocus: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-testid="drawer-scrim"
          className="fixed inset-0 z-50 bg-scrim"
        />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 left-0 z-50 flex w-[min(318px,calc(100vw-56px))] flex-col overflow-y-auto border-r border-line bg-sidebar shadow-dialog"
          // Escape in a text field (rename, new name) cancels the field, not the drawer.
          onEscapeKeyDown={(e) => e.target instanceof HTMLInputElement && e.preventDefault()}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const active = document.activeElement;
            if (!active || active === document.body) returnFocus.current?.focus();
          }}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
