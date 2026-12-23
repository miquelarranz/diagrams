import type { Style, StyleSetting } from "@diagrams/shared";
import * as Popover from "@radix-ui/react-popover";
import { useState } from "react";
import type { Frame } from "./inline-diagram";
import { SettingRow } from "./style-panel";
import { Icon, IconButton, Segmented } from "./ui";

const FILLS = ["#DCE8FF", "#CCEFE9", "#FDE7C7", "#F9D5DB", "#E6DEFA", "#E9E8E4", "#FFFFFF"];

/** What the pickers change: the clicked element, or everything like it. */
export interface PopoverScope {
  value: "element" | "all";
  label: string;
  /** What is set here, and what shows where nothing is. */
  own: Style;
  base: Style;
  rows: StyleSetting<keyof Style>[];
  /** The setting that the fill swatches write; none for a line. */
  swatches?: keyof Style;
  changed: boolean;
  onChange: (next: Style) => void;
  onReset: () => void;
  /** Where the change is written. */
  note: string;
}

export interface ElementPopoverProps {
  frame: Frame;
  label: string;
  /** What kind of element it is. */
  badge: string;
  /** Empty when the element's source line cannot be found. */
  scopes: PopoverScope[];
  disabled?: boolean;
  onClose: () => void;
  /** Height at the bottom of the window that something (the code sheet) covers. */
  bottomInset?: number;
}

/** The dashed frame on the selected element and the popover that styles it. */
export function ElementPopover({
  frame,
  label,
  badge,
  scopes,
  disabled,
  onClose,
  bottomInset = 0,
}: ElementPopoverProps) {
  const [chosen, setChosen] = useState<PopoverScope["value"]>("element");
  const scope = scopes.find((s) => s.value === chosen) ?? scopes[0];
  const swatches = scope?.swatches;

  return (
    <Popover.Root open onOpenChange={(open) => !open && onClose()}>
      <Popover.Anchor asChild>
        <div
          aria-hidden="true"
          data-testid="selection-frame"
          className="pointer-events-none absolute -m-1.5 box-content rounded-[4px] border-[1.5px] border-dashed border-accent p-1"
          style={frame}
        />
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          side="top"
          sideOffset={10}
          collisionPadding={{ top: 12, right: 12, left: 12, bottom: 12 + bottomInset }}
          aria-label={`Style ${label}`}
          className="z-40 max-h-[var(--radix-popover-content-available-height)] w-[328px] max-w-[calc(100vw-24px)] overflow-y-auto overflow-x-hidden rounded-menu border border-line bg-card pt-3.5 pb-2.5 shadow-menu"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="mb-2.5 flex items-center gap-2 px-4">
            <span className="truncate text-[13px] font-semibold text-ink">{label}</span>
            <span className="rounded-pill bg-canvas px-2 py-0.5 text-[11.5px] text-muted">
              {badge}
            </span>
            <IconButton label="Close" className="ml-auto -my-1" onClick={onClose}>
              <Icon name="x" size={14} />
            </IconButton>
          </div>
          {!scope ? (
            <p className="px-4 pb-1.5 text-[13px] text-ink-2">Edit this one in the source</p>
          ) : (
            <>
              {(scopes.length > 1 || scope.value === "all") && (
                <div className="mb-2.5 px-4">
                  <Segmented
                    label="What to change"
                    value={scope.value}
                    onValueChange={(v) => setChosen(v as PopoverScope["value"])}
                    options={scopes.map(({ value, label }) => ({ value, label }))}
                  />
                </div>
              )}
              {swatches && (
                <fieldset className="mb-1 flex gap-2 px-4" aria-label="Fill colors">
                  {FILLS.map((fill) => (
                    <button
                      key={fill}
                      type="button"
                      aria-label={`Fill ${fill}`}
                      aria-pressed={scope.own[swatches] === fill}
                      disabled={disabled}
                      onClick={() => scope.onChange({ ...scope.own, [swatches]: fill })}
                      className="size-6 rounded-full border border-black/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:ring-2 aria-pressed:ring-accent aria-pressed:ring-offset-2 aria-pressed:ring-offset-card disabled:opacity-50"
                      style={{ background: fill }}
                    />
                  ))}
                </fieldset>
              )}
              {scope.rows.map((setting) => (
                <SettingRow
                  key={`${scope.value}:${setting.key}`}
                  setting={setting}
                  style={scope.own}
                  base={scope.base}
                  onChange={scope.onChange}
                  disabled={disabled}
                />
              ))}
              <div className="mt-2 flex items-center gap-3 border-t border-line px-4 pt-2">
                <button
                  type="button"
                  disabled={disabled || !scope.changed}
                  onClick={scope.onReset}
                  className="flex items-center gap-1.5 rounded-row text-[12.5px] font-semibold text-muted focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
                >
                  <Icon name="reset" size={13} />
                  Reset
                </button>
                <span className="ml-auto text-right text-[12px] text-muted">{scope.note}</span>
              </div>
            </>
          )}
          <Popover.Arrow className="fill-card" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
