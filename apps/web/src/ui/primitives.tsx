import * as AvatarPrimitive from "@radix-ui/react-avatar";
import * as LabelPrimitive from "@radix-ui/react-label";
import * as SliderPrimitive from "@radix-ui/react-slider";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode, Ref } from "react";
import { useId } from "react";

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");
const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

type ButtonVariant = "default" | "primary" | "danger";
const buttonStyles: Record<ButtonVariant, string> = {
  default: "border border-line bg-card text-ink hover:bg-canvas",
  primary: "border border-accent bg-accent text-white hover:opacity-90",
  danger: "border border-danger bg-card text-danger hover:bg-canvas",
};

export function Button({
  variant = "default",
  className,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-button px-3 py-1.5 text-[13px] font-medium disabled:opacity-50",
        focusRing,
        buttonStyles[variant],
        className,
      )}
      {...rest}
    />
  );
}

/** A square button with only an icon: `label` is required so it always has a name. */
export function IconButton({
  label,
  className,
  children,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  label: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cx(
        "inline-flex size-7 items-center justify-center rounded-row text-muted hover:bg-canvas hover:text-ink",
        focusRing,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Chip({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-pill border border-line bg-card px-2.5 py-0.5 text-xs text-ink",
        className,
      )}
      {...rest}
    />
  );
}

type BadgeTone = "neutral" | "accent" | "success";
const badgeStyles: Record<BadgeTone, string> = {
  neutral: "bg-canvas text-muted",
  accent: "bg-accent-soft text-accent",
  success: "bg-canvas text-success",
};
export function Badge({
  tone = "neutral",
  className,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-pill px-2 py-0.5 text-[11px] font-semibold",
        badgeStyles[tone],
        className,
      )}
      {...rest}
    />
  );
}

/** A label tied to its control. Pass a render function to receive the generated id. */
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <LabelPrimitive.Root htmlFor={id} className="text-xs font-medium text-muted">
        {label}
      </LabelPrimitive.Root>
      {children(id)}
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export const inputClass = cx(
  "w-full rounded-field border border-line bg-card px-3 py-2 text-[13px] text-ink placeholder:text-muted max-md:min-h-11 max-md:text-base",
  focusRing,
);

export function Toggle({
  label,
  className,
  ...rest
}: SwitchPrimitive.SwitchProps & { label: string }) {
  return (
    <SwitchPrimitive.Root
      aria-label={label}
      className={cx(
        "relative h-5 w-9 shrink-0 rounded-pill bg-line data-[state=checked]:bg-accent",
        // A 44 px touch area around the small switch.
        "max-md:after:absolute max-md:after:-inset-x-1 max-md:after:-inset-y-3",
        focusRing,
        className,
      )}
      {...rest}
    >
      <SwitchPrimitive.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow-card transition-transform data-[state=checked]:translate-x-[18px]" />
    </SwitchPrimitive.Root>
  );
}

/** Single-value slider. */
export function Slider({
  label,
  value,
  onValueChange,
  ...rest
}: Omit<SliderPrimitive.SliderProps, "value" | "onValueChange"> & {
  label: string;
  value: number;
  onValueChange: (value: number) => void;
}) {
  return (
    <SliderPrimitive.Root
      value={[value]}
      onValueChange={([next]) => next !== undefined && onValueChange(next)}
      className="relative flex h-5 in-data-touch:h-11 w-[104px] shrink-0 touch-none select-none items-center data-[disabled]:opacity-50"
      {...rest}
    >
      <SliderPrimitive.Track className="relative h-1 grow rounded-pill bg-line">
        <SliderPrimitive.Range className="absolute h-full rounded-pill bg-accent" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={label}
        className={cx("block size-3.5 rounded-full border-2 border-accent bg-white", focusRing)}
      />
    </SliderPrimitive.Root>
  );
}

export type SegmentedOption = { value: string; label: ReactNode; ariaLabel?: string };

/** Single-choice toggle group. Radix reports "" when the active item is clicked again; ignored. */
export function Segmented({
  value,
  onValueChange,
  options,
  label,
  itemClassName,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SegmentedOption[];
  label: string;
  itemClassName?: string;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      aria-label={label}
      onValueChange={(next) => next && onValueChange(next)}
      className="inline-flex gap-0.5 rounded-button bg-canvas p-0.5"
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          aria-label={o.ariaLabel}
          className={cx(
            "rounded-row px-2.5 py-1 text-xs font-medium text-muted max-md:min-h-11 max-md:min-w-11 data-[state=on]:bg-card data-[state=on]:text-ink data-[state=on]:shadow-card",
            focusRing,
            itemClassName,
          )}
        >
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

/** White card with an uppercase label bar. */
export function Card({
  label,
  actions,
  children,
  className,
}: {
  label: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cx(
        "flex flex-col overflow-hidden rounded-card border border-line bg-card shadow-card",
        className,
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-line px-4 py-2.5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</h2>
        {actions}
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <AvatarPrimitive.Root
      className={cx(
        "inline-flex size-7 items-center justify-center overflow-hidden rounded-full bg-accent-soft text-xs font-semibold text-accent",
        className,
      )}
    >
      <AvatarPrimitive.Fallback aria-label={name}>
        {name.trim().slice(0, 2).toUpperCase() || "?"}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
