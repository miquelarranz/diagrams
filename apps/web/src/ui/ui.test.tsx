import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Avatar,
  Badge,
  BottomSheet,
  type BottomSheetProps,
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
  it("has the 19 icons of the spec, plus code, copy, reset, menu and the phone editor tools", () => {
    expect(ICON_NAMES).toHaveLength(26);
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

describe("BottomSheet", () => {
  // jsdom has no visual viewport; a controllable one stands in for the on-screen keyboard.
  const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
  beforeEach(() => {
    viewport.height = 800;
    viewport.offsetTop = 0;
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("innerHeight", 800);
  });
  afterEach(() => vi.unstubAllGlobals());

  const openKeyboard = (height: number, offsetTop = 0) =>
    act(() => {
      viewport.height = height;
      viewport.offsetTop = offsetTop;
      viewport.dispatchEvent(new Event("resize"));
    });

  function Harness({ onClose, ...props }: Partial<BottomSheetProps> & { onClose?: () => void }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Open sheet</Button>
        <input aria-label="Page input" />
        <BottomSheet
          title="Customize"
          snapPoints={[100, 0.5, 1]}
          defaultSnap={1}
          {...props}
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) onClose?.();
          }}
        >
          <input aria-label="Sheet input" />
        </BottomSheet>
      </>
    );
  }

  async function openSheet(props: Parameters<typeof Harness>[0] = {}) {
    const user = userEvent.setup();
    render(<Harness {...props} />);
    const opener = screen.getByRole("button", { name: "Open sheet" });
    await user.click(opener);
    const sheet = await screen.findByRole("dialog", { name: "Customize" });
    const handle = within(sheet).getByRole("slider", { name: "Resize sheet" });
    return { user, opener, sheet, handle };
  }

  const drag = (handle: HTMLElement, from: number, to: number) => {
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientY: from });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: to });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: to });
  };

  it("leaves focus in a text field that took it while the sheet was closing", async () => {
    await openSheet();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    // Before the sheet has handed focus back, which it does a tick later.
    const field = screen.getByRole("textbox", { name: "Page input" });
    act(() => field.focus());
    await act(() => new Promise((done) => setTimeout(done, 10)));
    expect(field).toHaveFocus();
  });

  it("opens at the default snap point", async () => {
    const { sheet } = await openSheet();
    expect(sheet.style.height).toBe("400px");
    expect(sheet.style.bottom).toBe("0px");
  });

  it("follows the pointer and settles on the nearest snap point", async () => {
    const { sheet, handle } = await openSheet();
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientY: 400 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 300 });
    expect(sheet.style.height).toBe("500px");
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 300 });
    expect(sheet.style.height).toBe("400px");
    drag(handle, 400, 150);
    expect(sheet.style.height).toBe("800px");
    drag(handle, 0, 650);
    expect(sheet.style.height).toBe("100px");
  });

  it("goes back to its snap point when the drag is cancelled", async () => {
    const { sheet, handle } = await openSheet();
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientY: 400 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 100 });
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    expect(sheet.style.height).toBe("400px");
  });

  it("moves between snap points with the arrow keys, Home and End", async () => {
    const onSnapChange = vi.fn();
    const { user, sheet, handle } = await openSheet({ onSnapChange });
    handle.focus();
    await user.keyboard("{ArrowUp}");
    expect(sheet.style.height).toBe("800px");
    expect(handle).toHaveAttribute("aria-valuenow", "3");
    expect(onSnapChange).toHaveBeenLastCalledWith(2);
    await user.keyboard("{ArrowUp}{ArrowDown}{ArrowDown}");
    expect(sheet.style.height).toBe("100px");
    await user.keyboard("{ArrowDown}");
    expect(sheet.style.height).toBe("100px");
    await user.keyboard("{End}");
    expect(sheet.style.height).toBe("800px");
    await user.keyboard("{Home}");
    expect(sheet.style.height).toBe("100px");
  });

  it("orders snap points by height, whatever order they are given in", async () => {
    const { user, sheet, handle } = await openSheet({ snapPoints: [1, 100, 0.5], defaultSnap: 1 });
    handle.focus();
    await user.keyboard("{ArrowUp}");
    expect(sheet.style.height).toBe("400px");
  });

  it("can have its snap point controlled by the caller", async () => {
    const onSnapChange = vi.fn();
    const { user, sheet, handle } = await openSheet({ snap: 0, onSnapChange });
    handle.focus();
    await user.keyboard("{ArrowUp}");
    expect(onSnapChange).toHaveBeenCalledWith(1);
    expect(sheet.style.height).toBe("100px");
  });

  it("modal: takes focus, keeps it, closes with Escape and returns it", async () => {
    const onClose = vi.fn();
    const { user, opener, sheet } = await openSheet({ onClose });
    expect(sheet).toContainElement(document.activeElement as HTMLElement);
    for (let i = 0; i < 4; i++) {
      await user.tab();
      expect(sheet).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("modal: dims the page and closes on a scrim tap", async () => {
    const onClose = vi.fn();
    await openSheet({ onClose });
    const scrim = document.querySelector("[data-sheet-scrim]") as HTMLElement;
    expect(scrim).toHaveClass("bg-scrim");
    await userEvent.setup({ pointerEventsCheck: 0 }).click(scrim);
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("modal: closes when swiped down below the lowest snap point", async () => {
    const onClose = vi.fn();
    const { handle } = await openSheet({ onClose, snapPoints: [0.5, 1], defaultSnap: 0 });
    drag(handle, 400, 420);
    expect(onClose).not.toHaveBeenCalled();
    drag(handle, 400, 600);
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens at the default snap point again after closing", async () => {
    const { user, opener, handle } = await openSheet();
    handle.focus();
    await user.keyboard("{End}{Escape}");
    await user.click(opener);
    expect((await screen.findByRole("dialog")).style.height).toBe("400px");
  });

  it("non-modal: no scrim, the page stays usable and outside taps do not close it", async () => {
    const onClose = vi.fn();
    const { user, opener, sheet } = await openSheet({ modal: false, onClose });
    expect(document.querySelector("[data-sheet-scrim]")).toBeNull();
    expect(opener).toHaveFocus();
    const input = screen.getByRole("textbox", { name: "Page input" });
    await user.click(input);
    await user.type(input, "hi");
    expect(input).toHaveValue("hi");
    expect(sheet).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("non-modal: swiping down stops at the lowest snap point", async () => {
    const onClose = vi.fn();
    const { sheet, handle } = await openSheet({ modal: false, onClose });
    drag(handle, 400, 800);
    expect(sheet.style.height).toBe("100px");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("non-modal: Escape closes it, but not from a text field", async () => {
    const onClose = vi.fn();
    const { user, handle } = await openSheet({ modal: false, onClose });
    await user.click(screen.getByRole("textbox", { name: "Sheet input" }));
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    handle.focus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Open sheet" })).toHaveFocus());
  });

  it("stays above the on-screen keyboard", async () => {
    const { user, sheet, handle } = await openSheet();
    openKeyboard(500);
    expect(sheet.style.bottom).toBe("300px");
    expect(sheet.style.height).toBe("250px");
    handle.focus();
    await user.keyboard("{End}");
    expect(sheet.style.height).toBe("500px");
    openKeyboard(500, 100);
    expect(sheet.style.bottom).toBe("200px");
    openKeyboard(80);
    expect(sheet.style.height).toBe("80px");
  });

  it("keeps the focused field in view when the keyboard opens", async () => {
    const { user } = await openSheet();
    const input = screen.getByRole("textbox", { name: "Sheet input" });
    await user.click(input);
    const scrollIntoView = vi.fn();
    input.scrollIntoView = scrollIntoView;
    openKeyboard(500);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("scrolls to the focused field again once the sheet reaches its new height", async () => {
    const { user, sheet } = await openSheet();
    const input = screen.getByRole("textbox", { name: "Sheet input" });
    await user.click(input);
    openKeyboard(500);
    // Until the height transition ends the sheet is still tall, so an early scroll does nothing.
    const scrollIntoView = vi.fn();
    input.scrollIntoView = scrollIntoView;
    fireEvent.transitionEnd(input, { propertyName: "height" });
    fireEvent.transitionEnd(sheet, { propertyName: "opacity" });
    expect(scrollIntoView).not.toHaveBeenCalled();
    fireEvent.transitionEnd(sheet, { propertyName: "height" });
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });
});
