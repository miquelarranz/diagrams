import { type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";
import { EditorShellContext } from "./diagram-editor";
import { Icon, IconButton, Menu } from "./ui";

/**
 * A phone's editor header, put in the shell's header row: the name over its save state, the main
 * action, and a "More actions" menu for the rest. Without a shell it renders where it is.
 */
export function MobileHeader({
  title,
  status,
  action,
  menu,
}: {
  title: string;
  status: ReactNode;
  action: ReactNode;
  /** `MenuItem`s; no menu button without them. */
  menu?: ReactNode;
}) {
  const { headerSlot } = useContext(EditorShellContext);
  const header = (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-base font-semibold tracking-tight text-ink">{title}</h2>
        {status}
      </div>
      {action}
      {menu && (
        <Menu
          trigger={
            <IconButton
              label="More actions"
              className="size-11 shrink-0 border border-line bg-card"
            >
              <Icon name="dots" size={20} />
            </IconButton>
          }
        >
          {menu}
        </Menu>
      )}
    </div>
  );
  return headerSlot ? createPortal(header, headerSlot) : header;
}
