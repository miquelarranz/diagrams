import {
  DEFAULT_DIAGRAM_FORMAT,
  type DiagramFormat,
  type DiagramSummary,
  type Folder,
} from "@diagrams/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type Dispatch,
  type DragEvent,
  type FormEvent,
  type SetStateAction,
  useRef,
  useState,
} from "react";
import * as api from "./api";
import { FormatTag, lastFormat, rememberFormat, useShowFormats } from "./format";
import type { Creating } from "./new-menu";
import { buildTree, isInside, type TreeNode } from "./tree";
import { ConfirmDialog, Icon, IconButton, Menu, MenuItem } from "./ui";

type Item = { kind: "folder" | "diagram"; id: string };
type Editing = { kind: "folder" | "diagram"; id: string } | { kind: "new"; parentId: string };
type Confirming = { item: Item; label: string; notEmpty: boolean };

const INDENT = 22;
/** Left padding of a row at `depth`; the guide of level n sits under the chevron of level n. */
const padFor = (depth: number) => depth * INDENT + 8;

const rowClass =
  "group relative flex h-8 items-center gap-1 rounded-row pr-1.5 text-[13.5px] text-ink hover:bg-hover max-md:h-11 max-md:pr-0 max-md:text-[15px]";
// Actions appear on hover, and stay reachable for keyboard users (focus) and while a menu is open.
// Touch has no hover: on a phone they are always shown, at tap-target size.
const actionClass =
  "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 max-md:size-11 max-md:shrink-0 max-md:opacity-100";
// The tag makes way for the menu button whenever that one shows (not on a phone: it is below).
const tagClass =
  "flex md:ml-auto md:group-hover:invisible md:group-focus-within:invisible md:group-has-data-[state=open]:invisible";
// 16 px text keeps phones from zooming into a focused field.
const fieldClass =
  "h-6 w-full rounded-row border border-accent-fg bg-card px-1.5 text-[13.5px] text-ink outline-none max-md:h-9 max-md:text-base";

export function LibraryTree({
  selectedId,
  onSelect,
  creating = null,
  onCreatingDone = () => {},
  collapsedState,
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** A diagram or folder being named at the top level (from the New menu). */
  creating?: Creating | null;
  onCreatingDone?: () => void;
  /** Collapsed folder ids, when the owner wants them to outlive the tree (the mobile drawer). */
  collapsedState?: [Set<string>, Dispatch<SetStateAction<Set<string>>>];
}) {
  const qc = useQueryClient();
  const folders = useQuery({ queryKey: ["folders"], queryFn: api.listFolders });
  const diagrams = useQuery({ queryKey: ["diagrams"], queryFn: api.listDiagrams });
  const showFormats = useShowFormats();
  const ownCollapsed = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = collapsedState ?? ownCollapsed;
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | "root" | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const dragged = useRef<Item | null>(null);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["folders"] }),
      qc.invalidateQueries({ queryKey: ["diagrams"] }),
    ]);
  const mutation = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => setProblem(null),
    onError: (e: Error) => setProblem(e.message),
    onSettled: refresh,
  });
  const run = (fn: () => Promise<unknown>) => mutation.mutate(fn);

  if (folders.isPending || diagrams.isPending) {
    return (
      <p role="status" className="p-3 text-sm text-muted">
        Loading your diagrams…
      </p>
    );
  }
  if (folders.isError || diagrams.isError) {
    const message = (folders.error ?? diagrams.error)?.message;
    return (
      <div role="alert" className="p-3 text-sm">
        <p className="text-danger">Could not load your diagrams: {message}</p>
        <button
          type="button"
          className="mt-2 underline text-accent-fg max-md:min-h-11"
          onClick={() => {
            void folders.refetch();
            void diagrams.refetch();
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  const tree = buildTree(folders.data, diagrams.data);
  const folderName = (id: string) => folders.data.find((f) => f.id === id)?.name ?? "folder";

  function submitEdit(e: FormEvent<HTMLFormElement>, current: Editing) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "").trim();
    setEditing(null);
    if (!name) return;
    if (current.kind === "new") {
      // Inside a folder there is no format to choose: the last used one.
      run(() => createIn(name, current.parentId, lastFormat() ?? DEFAULT_DIAGRAM_FORMAT));
    } else if (current.kind === "folder") {
      run(() => api.renameFolder(current.id, name));
    } else {
      run(() => api.renameDiagram(current.id, name));
    }
  }

  async function createIn(title: string, folderId: string | null, format: DiagramFormat) {
    const d = await api.createDiagram(title, folderId, format);
    rememberFormat(format);
    onSelect(d.id);
  }

  function performDelete({ item, label, notEmpty }: Confirming) {
    if (item.kind === "diagram") {
      run(async () => {
        await api.deleteDiagram(item.id);
        if (selectedId === item.id) onSelect(null);
      });
      return;
    }
    run(async () => {
      if (notEmpty) {
        await api.deleteFolder(item.id, true);
        onSelect(null);
        return;
      }
      try {
        await api.deleteFolder(item.id, false);
      } catch (e) {
        if (!(e instanceof api.ApiError && e.code === "folder_not_empty")) throw e;
        // Someone added something since the tree was drawn: ask again before deleting it all.
        setConfirming({ item, label, notEmpty: true });
      }
    });
  }

  function drop(target: string | null) {
    const item = dragged.current;
    dragged.current = null;
    endDrag();
    if (!item) return;
    if (item.kind === "folder") {
      if (item.id === target || isInside(folders.data as Folder[], target, item.id)) {
        setProblem("A folder cannot be moved into itself or one of its subfolders.");
        return;
      }
      run(() => api.moveFolder(item.id, target));
    } else {
      run(() => api.moveDiagram(item.id, target));
    }
  }

  function endDrag() {
    setDropTarget(null);
    setDragging(false);
    setPointer(null);
  }

  const startDrag = (item: Item) => (e: DragEvent) => {
    e.stopPropagation();
    dragged.current = item;
    setDragging(true);
    // The browser's drag image is a floating copy of the row.
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  };

  const over = (e: DragEvent, target: string | "root") => {
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(target);
    setPointer({ x: e.clientX, y: e.clientY });
  };

  const editForm = (current: Editing, initial: string, label: string) => (
    <form onSubmit={(e) => submitEdit(e, current)} className="min-w-0 flex-1">
      <input
        name="name"
        aria-label={label}
        defaultValue={initial}
        // biome-ignore lint/a11y/noAutofocus: the field appears on an explicit user action
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => setEditing(null)}
        onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
        className={fieldClass}
      />
    </form>
  );

  const rowMenu = (label: string, item: Item, name: string, className = "") => (
    <Menu
      // Rename moves focus into the inline field; do not hand it back to the trigger.
      onCloseAutoFocus={(e) => editing && e.preventDefault()}
      trigger={
        <IconButton label={label} className={`size-6 ${actionClass} ${className}`}>
          <Icon name="dots" />
        </IconButton>
      }
    >
      <MenuItem onSelect={() => setEditing({ kind: item.kind, id: item.id })}>Rename</MenuItem>
      <MenuItem
        danger
        onSelect={() => {
          const children = item.kind === "folder" ? childCount(tree, item.id) : 0;
          setConfirming({ item, label: name, notEmpty: children > 0 });
        }}
      >
        Delete
      </MenuItem>
    </Menu>
  );

  function submitRoot(e: FormEvent<HTMLFormElement>, what: Creating) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "").trim();
    onCreatingDone();
    if (!name) return;
    if (what.what === "folder") {
      run(() => api.createFolder(name, null));
    } else {
      run(() => createIn(name, null, what.format));
    }
  }

  const rootNewRow = (what: Creating) => (
    <li
      className="flex h-8 items-center gap-1 pr-1.5 max-md:h-11"
      style={{ paddingLeft: padFor(0) }}
    >
      <span className="w-4" />
      <Icon
        name={what.what === "folder" ? "folder" : "diagram"}
        className={`shrink-0 ${what.what === "folder" ? "text-folder" : "text-accent-fg"}`}
      />
      <form onSubmit={(e) => submitRoot(e, what)} className="min-w-0 flex-1">
        <input
          name="name"
          aria-label={what.what === "folder" ? "New folder name" : "New diagram name"}
          // biome-ignore lint/a11y/noAutofocus: the field appears on an explicit user action
          autoFocus
          onBlur={onCreatingDone}
          onKeyDown={(e) => e.key === "Escape" && onCreatingDone()}
          className={fieldClass}
        />
      </form>
    </li>
  );

  const newRow = (parentId: string, depth: number) => {
    if (editing?.kind !== "new" || editing.parentId !== parentId) return null;
    return (
      <li
        className="flex h-8 items-center gap-1 pr-1.5 max-md:h-11"
        style={{ paddingLeft: padFor(depth) }}
      >
        <span className="w-4" />
        <Icon name="diagram" className="shrink-0 text-accent-fg" />
        {editForm(editing, "", "New diagram name")}
      </li>
    );
  };

  const renderNode = (node: TreeNode, depth: number) => {
    const pad = { paddingLeft: padFor(depth) };
    if (node.kind === "diagram") {
      const d: DiagramSummary = node.diagram;
      const item: Item = { kind: "diagram", id: d.id };
      const isEditing = editing?.kind === "diagram" && editing.id === d.id;
      const selected = selectedId === d.id;
      return (
        <li
          key={d.id}
          draggable
          onDragStart={startDrag(item)}
          onDragEnd={endDrag}
          className={`${rowClass} ${selected ? "bg-selected font-medium" : ""}`}
          style={pad}
        >
          {/* same column as a folder's chevron, so icons line up at every depth */}
          <span className="w-4 shrink-0" />
          {isEditing ? (
            <>
              <Icon name="diagram" className="shrink-0 text-accent-fg" />
              {editForm({ kind: "diagram", id: d.id }, d.title, `Rename ${d.title}`)}
            </>
          ) : (
            <>
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 rounded-row text-left outline-none focus-visible:ring-2 focus-visible:ring-accent-fg max-md:self-stretch"
                aria-current={selected ? "true" : undefined}
                onClick={() => onSelect(d.id)}
              >
                <Icon name="diagram" className="shrink-0 text-accent-fg" />
                {/* On a phone the tag goes under the name, which keeps the row's whole width. */}
                <span className="flex min-w-0 flex-1 items-center gap-2 max-md:flex-col max-md:items-start max-md:gap-0 max-md:leading-tight">
                  <span className="max-w-full truncate" title={d.title}>
                    {d.title}
                  </span>
                  {showFormats && (
                    <span className={tagClass}>
                      <FormatTag format={d.format} />
                    </span>
                  )}
                </span>
              </button>
              {/* Beside a tag the menu button lies over it, so the tag sits at the row's edge. */}
              {rowMenu(
                `Actions for ${d.title}`,
                item,
                d.title,
                showFormats ? "md:absolute md:right-1.5" : "",
              )}
            </>
          )}
        </li>
      );
    }
    const f = node.folder;
    const item: Item = { kind: "folder", id: f.id };
    const open = !collapsed.has(f.id);
    const isEditing = editing?.kind === "folder" && editing.id === f.id;
    const toggle = () =>
      setCollapsed((s) => {
        const n = new Set(s);
        if (!n.delete(f.id)) n.add(f.id);
        return n;
      });
    return (
      <li key={f.id}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: drop target; every action also has a button */}
        <div
          draggable
          onDragStart={startDrag(item)}
          onDragEnd={endDrag}
          onDragOver={(e) => over(e, f.id)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            drop(f.id);
          }}
          data-testid={`folder-${f.name}`}
          className={`${rowClass} font-medium ${dropTarget === f.id ? "bg-accent-soft ring-2 ring-accent-fg" : ""}`}
          style={pad}
        >
          <button
            type="button"
            aria-label={`${open ? "Collapse" : "Expand"} ${f.name}`}
            aria-expanded={open}
            className="flex size-4 shrink-0 items-center justify-center rounded text-muted outline-none focus-visible:ring-2 focus-visible:ring-accent-fg max-md:-mx-3.5 max-md:size-11"
            onClick={toggle}
          >
            <Icon name={open ? "chevd" : "chev"} size={14} />
          </button>
          {isEditing ? (
            <>
              <Icon name="folder" className="shrink-0 text-folder" />
              {editForm({ kind: "folder", id: f.id }, f.name, `Rename ${f.name}`)}
            </>
          ) : (
            <>
              <button
                type="button"
                tabIndex={-1}
                className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none max-md:self-stretch"
                onClick={toggle}
              >
                <Icon name="folder" className="shrink-0 text-folder" />
                <span className="truncate">{f.name}</span>
                {!open && node.children.length > 0 && (
                  <span
                    className="ml-auto text-xs font-normal text-muted group-hover:hidden"
                    title={`${node.children.length} items`}
                  >
                    {node.children.length}
                  </span>
                )}
              </button>
              <IconButton
                label={`New diagram in ${f.name}`}
                className={`size-6 ${actionClass}`}
                onClick={() => {
                  setCollapsed((s) => {
                    const n = new Set(s);
                    n.delete(f.id);
                    return n;
                  });
                  setEditing({ kind: "new", parentId: f.id });
                }}
              >
                <Icon name="plus" />
              </IconButton>
              {rowMenu(`Actions for ${f.name}`, item, f.name)}
            </>
          )}
        </div>
        {open && (
          <ul className="relative">
            {/* indent guide, under this folder's chevron */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-px bg-line"
              style={{ left: depth * INDENT + 16 }}
            />
            {newRow(f.id, depth + 1)}
            {node.children.map((c) => renderNode(c, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  const confirmingFolder = confirming?.item.kind === "folder";
  const dropLabel =
    dropTarget === "root"
      ? "Move to the top level"
      : dropTarget
        ? `Move to ${folderName(dropTarget)}`
        : null;

  return (
    <div className="flex h-full flex-col">
      {problem && (
        <p role="alert" className="px-3 py-1 text-sm text-danger">
          {problem}
        </p>
      )}
      <ul
        aria-label="Diagram tree"
        className={`flex-1 overflow-auto px-2 py-1 ${dropTarget === "root" ? "ring-2 ring-inset ring-accent-fg" : ""}`}
        onDragOver={(e) => over(e, "root")}
        onDragLeave={() => setDropTarget(null)}
        onDrop={(e) => {
          e.preventDefault();
          drop(null);
        }}
      >
        {creating && rootNewRow(creating)}
        {tree.map((n) => renderNode(n, 0))}
        {tree.length === 0 && editing === null && !creating && (
          <li className="px-3 py-4 text-sm text-muted">
            Nothing here yet. Use the New button to create your first diagram or folder.
          </li>
        )}
        {dragging && (
          <li
            className={`mx-1 mt-2 rounded-row border border-dashed px-3 py-2 text-center text-xs ${dropTarget === "root" ? "border-accent-fg bg-accent-soft text-accent-fg" : "border-line text-muted"}`}
          >
            Drop here to move to the top level
          </li>
        )}
      </ul>
      {dragging && dropLabel && pointer && (
        <div
          role="status"
          className="pointer-events-none fixed z-50 rounded-row bg-card px-2 py-1 text-xs font-semibold text-accent-fg shadow-menu ring-1 ring-line"
          style={{ left: pointer.x + 12, top: pointer.y + 16 }}
        >
          {dropLabel}
        </div>
      )}
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(o) => !o && setConfirming(null)}
        title={
          !confirming
            ? ""
            : confirmingFolder
              ? confirming.notEmpty
                ? `Delete folder "${confirming.label}" and everything in it?`
                : `Delete folder "${confirming.label}"?`
              : `Delete diagram "${confirming.label}"?`
        }
        description={
          confirming?.notEmpty
            ? `Folder "${confirming.label}" is not empty. Its diagrams and subfolders will be deleted too.`
            : "This cannot be undone."
        }
        confirmLabel="Delete"
        onConfirm={() => confirming && performDelete(confirming)}
      />
    </div>
  );
}

function childCount(tree: TreeNode[], id: string): number {
  for (const n of tree) {
    if (n.kind !== "folder") continue;
    if (n.folder.id === id) return n.children.length;
    const found = childCount(n.children, id);
    if (found >= 0) return found;
  }
  return -1;
}
