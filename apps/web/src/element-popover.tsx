import { PLANTUML_STYLE_SETTINGS, type Style, type StyleSetting } from "@diagrams/shared";
import * as Popover from "@radix-ui/react-popover";
import { useState } from "react";
import type { ElementColors } from "./element-source";
import type { Frame } from "./inline-diagram";
import { SettingRow } from "./style-panel";
import { Icon, IconButton, Segmented } from "./ui";

const FILLS = ["#DCE8FF", "#CCEFE9", "#FDE7C7", "#F9D5DB", "#E6DEFA", "#E9E8E4", "#FFFFFF"];

/** Each color of an element and the component setting that covers all of them. */
const COLORS = [
  { color: "fill", key: "componentFill", label: "Fill" },
  { color: "line", key: "componentBorder", label: "Border" },
  { color: "text", key: "componentText", label: "Text" },
] as const;

const setting = (key: keyof Style, label: string) =>
  ({
    ...(PLANTUML_STYLE_SETTINGS as readonly StyleSetting<keyof Style>[]).find((s) => s.key === key),
    label,
  }) as StyleSetting<keyof Style>;

/** The element's colors the pickers can show; names like `red` stay in the source, unshown. */
const asStyle = (colors: ElementColors): Style =>
  Object.fromEntries(
    COLORS.flatMap(({ color, key }) => {
      const value = colors[color];
      return value && /^[0-9a-f]{6}$/i.test(value) ? [[key, `#${value.toUpperCase()}`]] : [];
    }),
  );

export interface ElementPopoverProps {
  frame: Frame;
  label: string;
  isInterface: boolean;
  /** The element's inline colors; null when its source line cannot be found. */
  colors: ElementColors | null;
  onColors: (colors: ElementColors) => void;
  /** The diagram's own style and the theme's values under it. */
  style: Style;
  base: Style;
  onStyle: (style: Style) => void;
  disabled?: boolean;
  onClose: () => void;
  /** Height at the bottom of the window that something (the code sheet) covers. */
  bottomInset?: number;
}

/** The dashed frame on the selected component and the popover that styles it. */
export function ElementPopover({
  frame,
  label,
  isInterface,
  colors,
  onColors,
  style,
  base,
  onStyle,
  disabled,
  onClose,
  bottomInset = 0,
}: ElementPopoverProps) {
  const [scope, setScope] = useState<"element" | "all">("element");
  const element = scope === "element";
  const own = element ? asStyle(colors ?? {}) : style;
  const below = element ? { ...base, ...style } : base;

  const change = (next: Style) => {
    if (!element) return onStyle(next);
    const before = asStyle(colors ?? {});
    const merged = { ...colors };
    for (const { color, key } of COLORS) {
      if (next[key] === before[key]) continue;
      if (next[key] === undefined) delete merged[color];
      else merged[color] = next[key].slice(1);
    }
    onColors(merged);
  };

  const reset = () => {
    if (element) return onColors({});
    const { componentFill: _f, componentBorder: _b, componentText: _t, ...rest } = style;
    const { cornerRadius: _c, ...kept } = rest;
    onStyle(kept);
  };
  const changed = element
    ? Object.keys(colors ?? {}).length > 0
    : ["componentFill", "componentBorder", "componentText", "cornerRadius"].some((k) => k in style);
  const row = (key: keyof Style, name: string) => (
    <SettingRow
      setting={setting(key, name)}
      style={own}
      base={below}
      onChange={change}
      disabled={disabled}
    />
  );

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
          className="z-40 max-h-[var(--radix-popover-content-available-height)] w-[328px] overflow-y-auto overflow-x-hidden rounded-menu border border-line bg-card pt-3.5 pb-2.5 shadow-menu"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="mb-2.5 flex items-center gap-2 px-4">
            <span className="truncate text-[13px] font-semibold text-ink">{label}</span>
            <span className="rounded-pill bg-canvas px-2 py-0.5 text-[11.5px] text-muted">
              {isInterface ? "Interface" : "Component"}
            </span>
            <IconButton label="Close" className="ml-auto -my-1" onClick={onClose}>
              <Icon name="x" size={14} />
            </IconButton>
          </div>
          {colors === null ? (
            <p className="px-4 pb-1.5 text-[13px] text-ink-2">Edit this one in the source</p>
          ) : (
            <>
              <div className="mb-2.5 px-4">
                <Segmented
                  label="What to change"
                  value={scope}
                  onValueChange={(v) => setScope(v as "element" | "all")}
                  options={[
                    { value: "element", label: "This element" },
                    { value: "all", label: "All components" },
                  ]}
                />
              </div>
              <fieldset className="mb-1 flex gap-2 px-4" aria-label="Fill colors">
                {FILLS.map((fill) => (
                  <button
                    key={fill}
                    type="button"
                    aria-label={`Fill ${fill}`}
                    aria-pressed={own.componentFill === fill}
                    disabled={disabled}
                    onClick={() => change({ ...own, componentFill: fill })}
                    className="size-6 rounded-full border border-black/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:ring-2 aria-pressed:ring-accent aria-pressed:ring-offset-2 aria-pressed:ring-offset-card disabled:opacity-50"
                    style={{ background: fill }}
                  />
                ))}
              </fieldset>
              {row("componentFill", "Fill")}
              {row("componentBorder", "Border")}
              {row("componentText", "Text")}
              {!element && row("cornerRadius", "All corners")}
              <div className="mt-2 flex items-center gap-3 border-t border-line px-4 pt-2">
                <button
                  type="button"
                  disabled={disabled || !changed}
                  onClick={reset}
                  className="flex items-center gap-1.5 rounded-row text-[12.5px] font-semibold text-muted focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
                >
                  <Icon name="reset" size={13} />
                  Reset
                </button>
                <span className="ml-auto text-right text-[12px] text-muted">
                  {element
                    ? "Colors on one element are written to the source"
                    : "Changes apply to this diagram"}
                </span>
              </div>
            </>
          )}
          <Popover.Arrow className="fill-card" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
