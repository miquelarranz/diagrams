import type { Style } from "@diagrams/shared";
import { StylePanel } from "./style-panel";
import { Button, Card, Icon, IconButton } from "./ui";

interface Props {
  /** The theme that styles the diagram; undefined when there is none. */
  themeName: string | undefined;
  /** The theme's values, shown under the diagram's own. */
  base: Style;
  style: Style;
  onChange: (style: Style) => void;
  /** Why the preview cannot render; no change is applied meanwhile. */
  blocked: string | null;
  onRetry: () => void;
  onSaveAsTheme: () => void;
  disabled?: boolean;
  onClose: () => void;
}

/** This diagram's own look, on top of its theme. */
export function CustomizePanel({
  themeName,
  base,
  style,
  onChange,
  blocked,
  onRetry,
  onSaveAsTheme,
  disabled,
  onClose,
}: Props) {
  const count = Object.keys(style).length;
  const off = disabled || blocked !== null;
  return (
    <Card
      label="Customize"
      className="w-80 shrink-0 max-md:order-first max-md:h-[60dvh] max-md:w-full"
      actions={
        <IconButton label="Close Customize" className="-my-1.5" onClick={onClose}>
          <Icon name="x" size={14} />
        </IconButton>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <p className="border-b border-line px-4 py-3 text-[12.5px] leading-snug text-muted">
          {themeName === undefined ? (
            "No theme. Changes apply to this diagram only."
          ) : (
            <>
              Based on <b className="font-semibold text-ink">{themeName}</b>. Changes apply to this
              diagram only and sit on top of the theme.
            </>
          )}
        </p>
        {blocked !== null && (
          <div
            role="alert"
            className="flex items-start gap-2 border-b border-line px-4 py-2 text-[12.5px]"
          >
            <span className="min-w-0 flex-1 text-danger">
              Changes are paused until the preview renders: {blocked}
            </span>
            <Button onClick={onRetry}>Try again</Button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto">
          <StylePanel style={style} base={base} onChange={onChange} disabled={off} />
        </div>
        <div className="flex h-[54px] shrink-0 items-center gap-2 whitespace-nowrap border-t border-line bg-sidebar px-3 text-[12.5px] text-muted">
          <span>{count === 0 ? "No changes" : `${count} change${count === 1 ? "" : "s"}`}</span>
          <button
            type="button"
            className="flex items-center gap-1.5 rounded-row font-semibold focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
            disabled={off || count === 0}
            onClick={() => onChange({})}
          >
            <Icon name="reset" size={14} />
            Reset all
          </button>
          <Button
            className="ml-auto px-2 py-1"
            disabled={off || count === 0}
            onClick={onSaveAsTheme}
          >
            Save as theme…
          </Button>
        </div>
      </div>
    </Card>
  );
}
