import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  ConfirmDialog,
  Dialog,
  Field,
  ICON_NAMES,
  Icon,
  IconButton,
  inputClass,
  Menu,
  MenuCheckItem,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Segmented,
  Select,
  SelectItem,
  ToastHost,
  Toggle,
  Tooltip,
  TooltipProvider,
  useToast,
} from "./index";

afterEach(() => vi.useRealTimers());

describe("Icon", () => {
  it("has the 19 icons of the spec, plus code, reset and menu", () => {
    expect(ICON_NAMES).toHaveLength(22);
  });

  it("is hidden from screen readers by default and takes size and stroke width", () => {
    const { container } = render(<Icon name="plus" size={20} strokeWidth={2} />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("width", "20");
    expect(svg).toHaveAttribute("stroke-width", "2");
  });

  it("renders every icon with content", () => {
    for (const name of ICON_NAMES) {
      const { container, unmount } = render(<Icon name={name} />);
      expect(container.querySelector("svg")?.children.length).toBeGreaterThan(0);
      unmount();
    }
  });
});

describe("Menu", () => {
  const onRename = vi.fn();
  const renderMenu = () =>
    render(
      <Menu trigger={<IconButton label="More">x</IconButton>}>
        <MenuLabel>Diagram</MenuLabel>
        <MenuItem onSelect={onRename}>Rename</MenuItem>
        <MenuSeparator />
        <MenuCheckItem checked>Default</MenuCheckItem>
        <MenuItem danger>Delete</MenuItem>
      </Menu>,
    );

  it("opens from the keyboard, moves with arrows, closes with Esc and returns focus", async () => {
    const user = userEvent.setup();
    renderMenu();
    const button = screen.getByRole("button", { name: "More" });
    button.focus();
    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Rename" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(within(menu).getByRole("menuitemcheckbox", { name: "Default" })).toHaveFocus();
    expect(within(menu).getByRole("menuitemcheckbox")).toBeChecked();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("runs the item on Enter", async () => {
    const user = userEvent.setup();
    renderMenu();
    screen.getByRole("button", { name: "More" }).focus();
    await user.keyboard("{Enter}{Enter}");
    expect(onRename).toHaveBeenCalled();
  });
});

describe("ConfirmDialog", () => {
  function Harness({ onConfirm }: { onConfirm: () => void }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Delete it</Button>
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title="Delete diagram?"
          description="This cannot be undone."
          confirmLabel="Delete"
          onConfirm={onConfirm}
        />
      </>
    );
  }

  it("cancels with Esc, never confirming, and returns focus", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    const opener = screen.getByRole("button", { name: "Delete it" });
    await user.click(opener);
    expect(await screen.findByRole("alertdialog", { name: "Delete diagram?" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(opener).toHaveFocus();
  });

  it("keeps focus inside while open", async () => {
    const user = userEvent.setup();
    render(<Harness onConfirm={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Delete it" }));
    const dialog = await screen.findByRole("alertdialog");
    for (let i = 0; i < 4; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it("confirms only on the confirm button", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole("button", { name: "Delete it" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(onConfirm).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete it" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("Dialog", () => {
  it("is named by its title and closes with Esc", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange} title="Share" description="Anyone with the link">
        <p>body</p>
      </Dialog>,
    );
    expect(screen.getByRole("dialog", { name: "Share" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("Toast", () => {
  function Trigger() {
    const notify = useToast();
    return <Button onClick={() => notify("Imported 3 diagrams")}>Go</Button>;
  }

  it("is announced in a live region and disappears by itself", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <ToastHost>
        <Trigger />
      </ToastHost>,
    );
    await user.click(screen.getByRole("button", { name: "Go" }));
    await screen.findByText("Imported 3 diagrams");
    // Radix mirrors the toast into a visually hidden live region for screen readers.
    await waitFor(() => {
      const live = [...document.querySelectorAll("[role=status][aria-live]")];
      expect(live.some((el) => el.textContent?.includes("Imported 3 diagrams"))).toBe(true);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(screen.queryByText("Imported 3 diagrams")).toBeNull();
  });
});

describe("Select", () => {
  it("picks an option with the keyboard", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <Select value="a" onValueChange={onValueChange} label="Theme">
        <SelectItem value="a">Default</SelectItem>
        <SelectItem value="b">Blue</SelectItem>
      </Select>,
    );
    screen.getByRole("combobox", { name: "Theme" }).focus();
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("option", { name: "Blue" }));
    expect(onValueChange).toHaveBeenCalledWith("b");
  });
});

describe("Toggle, Segmented, Field", () => {
  it("toggles a switch", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(<Toggle label="Dark mode" checked={false} onCheckedChange={onCheckedChange} />);
    await user.click(screen.getByRole("switch", { name: "Dark mode" }));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("segmented control reports a choice and ignores re-clicking the active one", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <Segmented
        label="Format"
        value="a"
        onValueChange={onValueChange}
        options={[
          { value: "a", label: "A" },
          { value: "b", label: "B" },
        ]}
      />,
    );
    await user.click(screen.getByRole("radio", { name: "A" }));
    expect(onValueChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole("radio", { name: "B" }));
    expect(onValueChange).toHaveBeenCalledWith("b");
  });

  it("Field labels its input", () => {
    render(<Field label="Name">{(id) => <input id={id} className={inputClass} />}</Field>);
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
  });
});

describe("Tooltip and static pieces", () => {
  it("shows the tooltip on keyboard focus", async () => {
    const user = userEvent.setup();
    render(
      <TooltipProvider delayDuration={0}>
        <Tooltip label="History">
          <IconButton label="History">h</IconButton>
        </Tooltip>
      </TooltipProvider>,
    );
    await user.tab();
    expect((await screen.findAllByText("History")).length).toBeGreaterThan(0);
  });

  it("icon-only buttons are named", () => {
    render(
      <IconButton label="Close">
        <Icon name="x" />
      </IconButton>,
    );
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("renders card, chip, badge, avatar", () => {
    render(
      <>
        <Card label="Source">content</Card>
        <Chip>c</Chip>
        <Badge>Theme</Badge>
        <Avatar name="miquel" />
      </>,
    );
    expect(screen.getByRole("heading", { name: "Source" })).toBeInTheDocument();
    expect(screen.getByText("Theme")).toBeInTheDocument();
    expect(screen.getByLabelText("miquel")).toHaveTextContent("M");
  });
});
