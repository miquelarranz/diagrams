import * as Dropdown from "@radix-ui/react-dropdown-menu";
import type { ComponentProps, ReactNode } from "react";
import { Icon } from "./icon";

const itemClass =
  "flex cursor-default items-center gap-2 rounded-row px-2.5 py-1.5 text-[13px] text-ink outline-none data-[highlighted]:bg-canvas data-[disabled]:opacity-50 data-[variant=danger]:text-danger max-md:min-h-11";

/** Dropdown menu. `trigger` must be a single focusable element (a Button or IconButton). */
export function Menu({
  trigger,
  children,
  align = "end",
  onCloseAutoFocus,
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "center" | "end";
  /** Called when the menu closes; `preventDefault()` keeps focus where an action put it. */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>{trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align={align}
          sideOffset={6}
          onCloseAutoFocus={onCloseAutoFocus}
          className="z-50 min-w-48 rounded-menu border border-line bg-card p-1.5 shadow-menu max-md:max-h-(--radix-dropdown-menu-content-available-height) max-md:overflow-y-auto"
        >
          {children}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

export function MenuItem({
  icon,
  danger,
  children,
  ...rest
}: ComponentProps<typeof Dropdown.Item> & { icon?: ReactNode; danger?: boolean }) {
  return (
    <Dropdown.Item className={itemClass} data-variant={danger ? "danger" : undefined} {...rest}>
      {icon}
      {children}
    </Dropdown.Item>
  );
}

/** An item with a check mark when `checked` (the selected theme, for example). */
export function MenuCheckItem({ children, ...rest }: ComponentProps<typeof Dropdown.CheckboxItem>) {
  return (
    <Dropdown.CheckboxItem className={`${itemClass} pl-7 relative`} {...rest}>
      <Dropdown.ItemIndicator className="absolute left-2 inline-flex text-accent">
        <Icon name="check" size={14} />
      </Dropdown.ItemIndicator>
      {children}
    </Dropdown.CheckboxItem>
  );
}

/**
 * A segmented switch inside a menu. Its options are menu items, so the arrow keys reach them,
 * and choosing one keeps the menu open.
 */
export function MenuSegmented({
  label,
  value,
  onValueChange,
  options,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: { value: string; label: ReactNode }[];
}) {
  return (
    <Dropdown.RadioGroup
      aria-label={label}
      value={value}
      onValueChange={onValueChange}
      className="mx-2.5 mb-1.5 mt-0.5 inline-flex gap-0.5 rounded-button bg-canvas p-0.5"
    >
      {options.map((o) => (
        <Dropdown.RadioItem
          key={o.value}
          value={o.value}
          onSelect={(e) => e.preventDefault()}
          className="flex cursor-default items-center justify-center rounded-row px-3 py-1 text-xs font-medium text-muted outline-none data-[highlighted]:text-ink data-[highlighted]:ring-2 data-[highlighted]:ring-accent data-[state=checked]:bg-card data-[state=checked]:text-ink data-[state=checked]:shadow-card max-md:min-h-11 max-md:min-w-11"
        >
          {o.label}
        </Dropdown.RadioItem>
      ))}
    </Dropdown.RadioGroup>
  );
}

export function MenuSeparator() {
  return <Dropdown.Separator className="my-1 h-px bg-line" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <Dropdown.Label className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
      {children}
    </Dropdown.Label>
  );
}

/** A menu row with an on/off switch (the dark mode toggle). Selecting it keeps the menu open. */
export function MenuSwitchItem({
  children,
  checked,
  onCheckedChange,
  ...rest
}: Omit<ComponentProps<typeof Dropdown.CheckboxItem>, "onSelect">) {
  return (
    <Dropdown.CheckboxItem
      className={itemClass}
      checked={checked}
      onCheckedChange={onCheckedChange}
      onSelect={(e) => e.preventDefault()}
      {...rest}
    >
      {children}
      <span
        aria-hidden="true"
        className={`ml-auto relative h-4 w-7 rounded-pill ${checked ? "bg-accent" : "bg-line"}`}
      >
        <span
          className={`absolute top-0.5 size-3 rounded-full bg-white transition-all ${checked ? "left-[14px]" : "left-0.5"}`}
        />
      </span>
    </Dropdown.CheckboxItem>
  );
}

/** A menu row that is a link (a download, for example). */
export function MenuLink({ icon, children, ...rest }: ComponentProps<"a"> & { icon?: ReactNode }) {
  return (
    <Dropdown.Item asChild>
      <a className={itemClass} {...rest}>
        {icon}
        {children}
      </a>
    </Dropdown.Item>
  );
}
