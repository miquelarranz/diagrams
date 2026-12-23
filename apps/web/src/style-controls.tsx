/**
 * The row and the value controls of the visual style editor. Shared by the theme editor and any
 * other place that edits a `Style`: they know nothing about themes or preambles.
 */
import type { StyleSetting } from "@diagrams/shared";
import { useState } from "react";
import { Icon, IconButton, Select, SelectItem, Slider, Toggle } from "./ui";

type Of<T extends StyleSetting["type"]> = Extract<StyleSetting, { type: T }>;

interface ControlProps<S, V> {
  setting: S;
  /** Undefined when the setting is not set. */
  value: V | undefined;
  onChange: (value: V) => void;
  disabled?: boolean;
}

/**
 * For a row whose value sits on top of another one (a theme): a changed row has a dot and a reset
 * arrow after its control, an unchanged one says where its greyed value comes from.
 */
export interface Layer {
  changed: boolean;
  tag: "Theme" | "Accent" | "Default";
}

/** One setting: its name, its control and, when it is set, a way to unset it. */
export function StyleRow({
  label,
  onReset,
  error,
  layer,
  disabled,
  children,
}: {
  label: string;
  onReset?: () => void;
  error?: string | null;
  layer?: Layer;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="px-4" data-setting-row>
      <div className="flex h-[34px] items-center gap-2 in-data-touch:h-11">
        {layer && (
          <span
            aria-hidden="true"
            className={`size-1.5 shrink-0 rounded-full ${layer.changed ? "bg-accent" : ""}`}
          />
        )}
        <span
          className={`flex-1 whitespace-nowrap text-[13px] in-data-touch:min-w-0 in-data-touch:whitespace-normal in-data-touch:text-sm ${layer?.changed ? "font-semibold text-ink" : "text-ink-2"}`}
        >
          {label}
        </span>
        {!layer && onReset && !disabled && (
          <IconButton
            label={`Reset ${label}`}
            title="Unset"
            onClick={onReset}
            className="in-data-touch:size-11"
          >
            <Icon name="x" size={12} />
          </IconButton>
        )}
        {children}
        {layer &&
          (layer.changed ? (
            <span className="flex w-[34px] shrink-0 justify-end in-data-touch:-mr-2.5 in-data-touch:w-11">
              <IconButton
                label={`Reset ${label}`}
                title="Reset"
                onClick={onReset}
                disabled={disabled}
                className="disabled:opacity-50 in-data-touch:size-11"
              >
                <Icon name="reset" size={14} />
              </IconButton>
            </span>
          ) : (
            <span className="w-[34px] shrink-0 text-right text-[11px] text-muted max-md:w-11">
              {layer.tag}
            </span>
          ))}
      </div>
      {error && (
        <p role="alert" className="pb-1 text-right text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const HEX = /^#?[0-9a-f]{6}$/i;
/** Text that typing more could still turn into a colour. */
const PARTIAL_HEX = /^#?[0-9a-f]{0,6}$/i;
const COLOR_ERROR = "Use a #RRGGBB color";

/**
 * A swatch and a hex field, in its own row. Only a whole `#RRGGBB` is applied; anything else shows
 * an error (at once when it can no longer become a colour, else when the field is left).
 */
export function ColorRow({
  setting,
  value,
  onChange,
  onReset,
  disabled,
  layer,
}: ControlProps<Of<"color">, string> & { onReset: () => void; layer?: Layer }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const [seen, setSeen] = useState(value);
  // A new value (typed, picked, reset or edited as code) replaces whatever was being typed.
  if (value !== seen) {
    setSeen(value);
    setDraft(null);
  }
  const invalid = draft !== null && draft !== "" && !HEX.test(draft);
  const error = invalid && (left || !PARTIAL_HEX.test(draft)) ? COLOR_ERROR : null;

  const type = (text: string) => {
    setDraft(text);
    setLeft(false);
    if (HEX.test(text)) onChange(`#${text.replace("#", "").toUpperCase()}`);
  };
  const commit = () => {
    setLeft(true);
    if (draft === "") {
      setDraft(null);
      onReset();
    } else if (!invalid) setDraft(null);
  };

  return (
    <StyleRow
      label={setting.label}
      error={error}
      onReset={value === undefined ? undefined : onReset}
      layer={layer}
      disabled={disabled}
    >
      {/* The picker covers the whole cell, which is bigger than the swatch on a phone. */}
      <span className="relative flex size-[22px] shrink-0 items-center justify-center in-data-touch:size-11">
        <span
          className="size-[22px] rounded-[6px] border border-line"
          style={{ background: value ?? (layer && setting.default) }}
        />
        <input
          type="color"
          aria-label={`Pick ${setting.label}`}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          value={(value ?? setting.default).toLowerCase()}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
      </span>
      <input
        type="text"
        aria-label={setting.label}
        aria-invalid={!!error}
        spellCheck={false}
        placeholder={layer ? setting.default : "Default"}
        className="w-[76px] rounded-row border border-transparent bg-card px-1.5 py-1 font-mono text-xs text-ink-2 in-data-touch:h-11 in-data-touch:w-[88px] in-data-touch:text-base placeholder:text-muted hover:border-line focus-visible:outline-2 focus-visible:outline-accent aria-[invalid=true]:border-danger"
        value={draft ?? value ?? ""}
        disabled={disabled}
        onChange={(e) => type(e.target.value.trim())}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
    </StyleRow>
  );
}

export function FontControl({
  setting,
  value,
  onChange,
  disabled,
  layered,
}: ControlProps<Of<"font">, string> & { layered?: boolean }) {
  return (
    <fieldset disabled={disabled} className={layered ? "w-36" : "w-44"}>
      <Select
        label={setting.label}
        compact={layered}
        placeholder={layered ? setting.default : "Default"}
        value={value ?? ""}
        onValueChange={onChange}
      >
        {setting.options.map((font) => (
          <SelectItem key={font} value={font}>
            {font}
          </SelectItem>
        ))}
      </Select>
    </fieldset>
  );
}

/** − value + buttons; an unset value steps from the setting's default. */
export function StepperControl({
  setting,
  value,
  onChange,
  disabled,
}: ControlProps<Of<"number">, number>) {
  const current = value ?? setting.default;
  const step = (by: number) =>
    onChange(Math.min(setting.max, Math.max(setting.min, current + by * setting.step)));
  return (
    <span className="flex h-7 items-center rounded-row border border-line text-[12.5px] text-ink in-data-touch:h-11">
      <IconButton
        label={`Decrease ${setting.label}`}
        className="in-data-touch:size-11"
        disabled={disabled || current <= setting.min}
        onClick={() => step(-1)}
      >
        −
      </IconButton>
      <span className={`w-8 text-center font-medium ${value === undefined ? "text-muted" : ""}`}>
        {current}
      </span>
      <IconButton
        label={`Increase ${setting.label}`}
        className="in-data-touch:size-11"
        disabled={disabled || current >= setting.max}
        onClick={() => step(1)}
      >
        +
      </IconButton>
    </span>
  );
}

export function SliderControl({
  setting,
  value,
  onChange,
  disabled,
  unit,
}: ControlProps<Of<"number">, number> & { unit?: string }) {
  const current = value ?? setting.default;
  return (
    <span className="flex items-center gap-2.5">
      <Slider
        label={setting.label}
        min={setting.min}
        max={setting.max}
        step={setting.step}
        value={current}
        onValueChange={onChange}
        disabled={disabled}
      />
      <span className={`w-9 text-xs ${value === undefined ? "text-muted" : "text-ink-2"}`}>
        {unit ? `${current} ${unit}` : current}
      </span>
    </span>
  );
}

export function SwitchControl({
  setting,
  value,
  onChange,
  disabled,
}: ControlProps<Of<"switch">, boolean>) {
  return (
    <Toggle
      label={setting.label}
      checked={value ?? setting.default}
      onCheckedChange={onChange}
      disabled={disabled}
    />
  );
}
