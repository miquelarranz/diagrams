import { type DiagramSummary, type Folder, STARTER_TEMPLATES } from "@diagrams/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import * as api from "./api";
import { buildTree, isInside, type TreeNode } from "./tree";

type Item = { kind: "folder" | "diagram"; id: string };
type Editing =
  | { kind: "folder" | "diagram"; id: string }
  | { kind: "new"; of: Item["kind"]; parentId: string | null; templateId?: string };

const btn =
  "rounded px-1.5 text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-accent";

export function LibraryTree({
  selectedId,
  onSelect,
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const qc = useQueryClient();
  const folders = useQuery({ queryKey: ["folders"], queryFn: api.listFolders });
  const diagrams = useQuery({ queryKey: ["diagrams"], queryFn: api.listDiagrams });
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Editing | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | "root" | null>(null);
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
        <p className="text-red-600 dark:text-red-400">Could not load your diagrams: {message}</p>
        <button
          type="button"
          className="mt-2 underline text-accent"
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

  function submitEdit(e: FormEvent<HTMLFormElement>, current: Editing) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "").trim();
    setEditing(null);
    if (!name) return;
    if (current.kind === "new") {
      run(async () => {
        if (current.of === "folder") return api.createFolder(name, current.parentId);
        const template = STARTER_TEMPLATES.find((t) => t.id === current.templateId);
        const d = await api.createDiagram(name, current.parentId, template?.source);
        onSelect(d.id);
      });
    } else if (current.kind === "folder") {
      run(() => api.renameFolder(current.id, name));
    } else {
      run(() => api.renameDiagram(current.id, name));
    }
  }

  function remove(item: Item, label: string) {
    if (item.kind === "diagram") {
      if (!window.confirm(`Delete diagram "${label}"?`)) return;
      run(async () => {
        await api.deleteDiagram(item.id);
        if (selectedId === item.id) onSelect(null);
      });
      return;
    }
    run(async () => {
      try {
        await api.deleteFolder(item.id, false);
      } catch (e) {
        if (!(e instanceof api.ApiError && e.code === "folder_not_empty")) throw e;
        if (!window.confirm(`Folder "${label}" is not empty. Delete it and everything in it?`))
          return;
        await api.deleteFolder(item.id, true);
        onSelect(null);
      }
    });
  }

  function drop(target: string | null) {
    const item = dragged.current;
    dragged.current = null;
    setDropTarget(null);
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

  const editForm = (current: Editing, initial: string, label: string) => (
    <form onSubmit={(e) => submitEdit(e, current)} className="flex-1">
      <input
        name="name"
        aria-label={label}
        defaultValue={initial}
        // biome-ignore lint/a11y/noAutofocus: the field appears on an explicit user action
        autoFocus
        onBlur={() => setEditing(null)}
        onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
        className="w-full rounded border border-rule bg-bg px-1 text-sm"
      />
    </form>
  );

  const addButtons = (parentId: string | null, where: string) => (
    <>
      <button
        type="button"
        className={btn}
        aria-label={`New diagram in ${where}`}
        onClick={() => setEditing({ kind: "new", of: "diagram", parentId })}
      >
        +d
      </button>
      <button
        type="button"
        className={btn}
        aria-label={`New folder in ${where}`}
        onClick={() => setEditing({ kind: "new", of: "folder", parentId })}
      >
        +f
      </button>
      <select
        className={`${btn} w-6 bg-transparent`}
        aria-label={`New diagram from template in ${where}`}
        value=""
        onChange={(e) =>
          e.target.value &&
          setEditing({ kind: "new", of: "diagram", parentId, templateId: e.target.value })
        }
      >
        <option value="">+t</option>
        {STARTER_TEMPLATES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </>
  );

  const newRow = (parentId: string | null, depth: number) => {
    if (editing?.kind !== "new" || editing.parentId !== parentId) return null;
    return (
      <li className="flex py-0.5" style={{ paddingLeft: depth * 16 + 8 }}>
        {editForm(editing, "", editing.of === "folder" ? "New folder name" : "New diagram name")}
      </li>
    );
  };

  const renderNode = (node: TreeNode, depth: number) => {
    const pad = { paddingLeft: depth * 16 + 8 };
    if (node.kind === "diagram") {
      const d: DiagramSummary = node.diagram;
      const item: Item = { kind: "diagram", id: d.id };
      const isEditing = editing?.kind === "diagram" && editing.id === d.id;
      return (
        <li
          key={d.id}
          draggable
          onDragStart={() => {
            dragged.current = item;
          }}
          className={`group flex items-center gap-1 py-0.5 pr-2 text-sm ${selectedId === d.id ? "bg-rule" : ""}`}
          style={pad}
        >
          {isEditing ? (
            editForm({ kind: "diagram", id: d.id }, d.title, `Rename ${d.title}`)
          ) : (
            <>
              <button
                type="button"
                className="flex-1 truncate text-left"
                aria-current={selectedId === d.id ? "true" : undefined}
                onClick={() => onSelect(d.id)}
              >
                {d.title}
              </button>
              <button
                type="button"
                className={btn}
                aria-label={`Rename ${d.title}`}
                onClick={() => setEditing({ kind: "diagram", id: d.id })}
              >
                ✎
              </button>
              <button
                type="button"
                className={btn}
                aria-label={`Delete ${d.title}`}
                onClick={() => remove(item, d.title)}
              >
                ✕
              </button>
            </>
          )}
        </li>
      );
    }
    const f = node.folder;
    const item: Item = { kind: "folder", id: f.id };
    const open = !collapsed.has(f.id);
    const isEditing = editing?.kind === "folder" && editing.id === f.id;
    return (
      <li key={f.id}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: drop target; every action also has a button */}
        <div
          draggable
          onDragStart={() => {
            dragged.current = item;
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDropTarget(f.id);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            drop(f.id);
          }}
          data-testid={`folder-${f.name}`}
          className={`flex items-center gap-1 py-0.5 pr-2 text-sm font-medium ${dropTarget === f.id ? "bg-rule outline outline-accent" : ""}`}
          style={pad}
        >
          <button
            type="button"
            aria-label={`${open ? "Collapse" : "Expand"} ${f.name}`}
            aria-expanded={open}
            className={btn}
            onClick={() =>
              setCollapsed((s) => {
                const n = new Set(s);
                if (!n.delete(f.id)) n.add(f.id);
                return n;
              })
            }
          >
            {open ? "▾" : "▸"}
          </button>
          {isEditing ? (
            editForm({ kind: "folder", id: f.id }, f.name, `Rename ${f.name}`)
          ) : (
            <>
              <span className="flex-1 truncate">{f.name}</span>
              {addButtons(f.id, f.name)}
              <button
                type="button"
                className={btn}
                aria-label={`Rename ${f.name}`}
                onClick={() => setEditing({ kind: "folder", id: f.id })}
              >
                ✎
              </button>
              <button
                type="button"
                className={btn}
                aria-label={`Delete ${f.name}`}
                onClick={() => remove(item, f.name)}
              >
                ✕
              </button>
            </>
          )}
        </div>
        {open && (
          <ul>
            {newRow(f.id, depth + 1)}
            {node.children.map((c) => renderNode(c, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-rule px-2 py-1.5 text-sm">
        <span className="font-heading text-base">Library</span>
        <span>{addButtons(null, "the library")}</span>
      </div>
      {problem && (
        <p role="alert" className="px-3 py-1 text-sm text-red-600 dark:text-red-400">
          {problem}
        </p>
      )}
      <ul
        aria-label="Diagram tree"
        className={`flex-1 overflow-auto py-1 ${dropTarget === "root" ? "outline outline-accent" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDropTarget("root");
        }}
        onDragLeave={() => setDropTarget(null)}
        onDrop={(e) => {
          e.preventDefault();
          drop(null);
        }}
      >
        {newRow(null, 0)}
        {tree.map((n) => renderNode(n, 0))}
        {tree.length === 0 && editing === null && (
          <li className="px-3 py-4 text-sm text-muted">
            Nothing here yet. Use “+d” above to create your first diagram, or “+f” to create a
            folder. Drag items onto folders to organise them.
          </li>
        )}
      </ul>
    </div>
  );
}
