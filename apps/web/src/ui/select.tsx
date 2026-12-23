import * as SelectPrimitive from "@radix-ui/react-select";
import type { ReactNode } from "react";
import { Icon } from "./icon";

export function Select({
  value,
  onValueChange,
  label,
  placeholder,
  children,
  id,
  compact,
  disabled,
}: {
  value: string;
  onValueChange: (value: string) => void;
  /** Accessible name when no visible label points at the trigger. */
  label?: string;
  placeholder?: string;
  children: ReactNode;
  id?: string;
  /** Fits a 34 px row, with the placeholder greyed. */
  compact?: boolean;
  disabled?: boolean;
}) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectPrimitive.Trigger
        id={id}
        aria-label={label}
        className={`inline-flex w-full items-center justify-between gap-2 border border-line bg-card text-[13px] text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-md:min-h-11 disabled:opacity-60 ${compact ? "h-7 rounded-row px-2.5 data-[placeholder]:text-muted" : "rounded-field px-3 py-2"}`}
      >
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon>
          <Icon name="chevd" size={14} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          className="z-50 min-w-[var(--radix-select-trigger-width)] rounded-menu border border-line bg-card p-1.5 shadow-menu"
        >
          <SelectPrimitive.Viewport>{children}</SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export function SelectItem({ value, children }: { value: string; children: ReactNode }) {
  return (
    <SelectPrimitive.Item
      value={value}
      className="relative flex cursor-default items-center rounded-row py-1.5 pl-7 pr-2.5 text-[13px] text-ink outline-none data-[highlighted]:bg-canvas max-md:min-h-11"
    >
      <SelectPrimitive.ItemIndicator className="absolute left-2 inline-flex text-accent">
        <Icon name="check" size={14} />
      </SelectPrimitive.ItemIndicator>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}
