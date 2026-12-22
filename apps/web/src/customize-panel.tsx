import type { Style } from "@diagrams/shared";
import { StylePanel } from "./style-panel";
import { BottomSheet, Button, Card, Icon, IconButton } from "./ui";

/** Low and usual: fractions of the visible screen, never all of it, so the diagram shows above. */
const SNAP_POINTS = [0.4, 0.68];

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
  /** A phone: rows and buttons of touch size. */
  touch?: boolean;
  /** A sheet instead of the card. Gets how much of the window's bottom the sheet covers. */
  onSheetHeight?: (covered: number) => void;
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
  touch,
  onSheetHeight,
}: Props) {
  const count = Object.keys(style).length;
  const off = disabled || blocked !== null;
  const sheet = onSheetHeight !== undefined;
  const basedOn = themeName !== undefined && (
    <>
      Based on <b className="font-semibold text-ink">{themeName}</b>
    </>
  );
  const close = (
    <IconButton
      label="Close Customize"
      className={sheet ? "ml-auto size-11 shrink-0" : "-my-1.5"}
      onClick={onClose}
    >
      <Icon name="x" size={14} />
    </IconButton>
  );
  const alert = blocked !== null && (
    <div
      role="alert"
      className="flex shrink-0 items-start gap-2 border-b border-line px-4 py-2 text-[12.5px]"
    >
      <span className="min-w-0 flex-1 text-danger">
        Changes are paused until the preview renders: {blocked}
      </span>
      <Button className="in-data-touch:h-11" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
  const rows = <StylePanel style={style} base={base} onChange={onChange} disabled={off} />;
  const footer = (
    <div
      className={`flex shrink-0 items-center gap-2 whitespace-nowrap border-t border-line bg-sidebar px-3 text-muted ${
        sheet
          ? "pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] text-[13px]"
          : "h-[54px] text-[12.5px]"
      }`}
    >
      <span>{count === 0 ? "No changes" : `${count} change${count === 1 ? "" : "s"}`}</span>
      <button
        type="button"
        className="flex items-center gap-1.5 rounded-row font-semibold in-data-touch:h-11 in-data-touch:px-1.5 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
        disabled={off || count === 0}
        onClick={() => onChange({})}
      >
        <Icon name="reset" size={14} />
        Reset all
      </button>
      <Button
        className="ml-auto px-2 py-1 in-data-touch:h-11 in-data-touch:px-3"
        disabled={off || count === 0}
        onClick={onSaveAsTheme}
      >
        Save as theme…
      </Button>
    </div>
  );

  if (sheet) {
    return (
      <BottomSheet
        open
        modal={false}
        title="Customize"
        snapPoints={SNAP_POINTS}
        defaultSnap={1}
        onHeightChange={onSheetHeight}
        onOpenChange={onClose}
      >
        <div data-touch className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2 border-b border-line pr-2 pb-2 pl-4">
            <div className="min-w-0">
              <p aria-hidden="true" className="text-base font-semibold text-ink">
                Customize
              </p>
              <p className="truncate text-[12.5px] text-muted">
                {basedOn || "No theme"}, this diagram only
              </p>
            </div>
            {close}
          </div>
          {alert}
          <div className="min-h-11 flex-1 overflow-auto overscroll-contain">{rows}</div>
          {footer}
        </div>
      </BottomSheet>
    );
  }
  return (
    <Card label="Customize" className="w-80 shrink-0" actions={close}>
      <div data-touch={touch || undefined} className="flex h-full min-h-0 flex-col">
        <p className="border-b border-line px-4 py-3 text-[12.5px] leading-snug text-muted">
          {basedOn ? (
            <>{basedOn}. Changes apply to this diagram only and sit on top of the theme.</>
          ) : (
            "No theme. Changes apply to this diagram only."
          )}
        </p>
        {alert}
        <div className="min-h-0 flex-1 overflow-auto">{rows}</div>
        {footer}
      </div>
    </Card>
  );
}
