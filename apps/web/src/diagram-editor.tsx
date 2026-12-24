import { type Diagram, MAX_PREAMBLE_LENGTH, type Style, type Theme } from "@diagrams/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ApiError, createTheme, getDiagram, listThemes, restoreRevision, saveDiagram } from "./api";
import { CodeSheet, FULL, PEEK } from "./code-sheet";
import { CustomizePanel } from "./customize-panel";
import { type DiagramElement, keyOf } from "./diagram-elements";
import { clearDraft, readDraft, writeDraft } from "./draft";
import { ElementPopover, type PopoverScope } from "./element-popover";
import { componentScopes, edgeScopes, nodeScopes, participantScopes } from "./element-scopes";
import { locateElement, readColors, writeColors } from "./element-source";
import { HistoryPanel, HistorySheet } from "./history-panel";
import { InlineDiagram } from "./inline-diagram";
import { onLiveChange } from "./live";
import { sameDrawing } from "./mermaid-source";
import { PanZoom } from "./pan-zoom";
import { PreviewToolbar, useExport } from "./preview-toolbar";
import { renderDiagram } from "./render-diagram";
import { SaveThemeDialog } from "./save-theme-dialog";
import { ShareDialog } from "./share-dialog";
import { SourceEditor } from "./source-editor";
import { buildStylePreamble, themeStyleOf } from "./style-format";
import {
  Button,
  Card,
  Icon,
  IconButton,
  Menu,
  MenuCheckItem,
  MenuItem,
  MenuLabel,
  MenuSeparator,
} from "./ui";
import { useIsShortTouch, useSheetEditor } from "./use-mobile";

export const RENDER_DELAY_MS = 400;
export const SAVE_DELAY_MS = 800;
export const RETRY_DELAY_MS = 4000;

/**
 * What the shell tells the editor: where to put the header controls (the shell's header row),
 * whether share links exist (not in local mode) and what "Edit themes…" does.
 */
export type EditorShell = {
  headerSlot: HTMLElement | null;
  local: boolean;
  onEditThemes: () => void;
};
export const EditorShellContext = createContext<EditorShell>({
  headerSlot: null,
  local: false,
  onEditThemes: () => {},
});

type Status = "saved" | "saving" | "unsaved" | "error" | "conflict";
const LABEL: Record<Status, string> = {
  saved: "Saved",
  saving: "Saving…",
  unsaved: "Unsaved changes",
  error: "Save failed, retrying…",
  conflict: "Conflict",
};

const STATUS_STYLE: Record<Status, string> = {
  saved: "text-success",
  saving: "text-muted",
  unsaved: "text-ink-2",
  error: "text-danger",
  conflict: "text-danger",
};

/**
 * The save state: its own colour, icon and words; `output` is a polite live region for screen
 * readers (`live` off for a second copy, so it is not announced twice).
 */
function SaveState({ status, live = true }: { status: Status; live?: boolean }) {
  const Tag = live ? "output" : "span";
  return (
    <Tag
      aria-live={live ? "polite" : undefined}
      data-status={status}
      className={`flex items-center gap-1.5 text-[12.5px] font-medium ${STATUS_STYLE[status]}`}
    >
      {status === "saved" ? (
        <Icon name="check" size={13} strokeWidth={2} />
      ) : (
        <span
          aria-hidden="true"
          className={`size-2 rounded-full ${
            status === "saving"
              ? "animate-pulse bg-muted"
              : status === "unsaved"
                ? "border-2 border-ink-2"
                : "bg-danger"
          }`}
        />
      )}
      {LABEL[status]}
    </Tag>
  );
}

const DEFAULT_THEME = "default";

/** The theme that styles a diagram: its own, else the user's default for its format. */
function themeOf(themes: Theme[], format: Diagram["format"], themeId: string | null) {
  const ofFormat = themes.filter((t) => t.format === format);
  return ofFormat.find((t) => t.id === themeId) ?? ofFormat.find((t) => t.isDefault);
}

type ThemeChoice = {
  themes: Theme[];
  format: Diagram["format"];
  themeId: string | null;
  onChange: (value: string) => void;
  onEdit: () => void;
};

/** "Default" (the user's default theme by name, or None), the built-in themes, then the user's own. */
function ThemeItems({ themes, format, themeId, onChange, onEdit }: ThemeChoice) {
  const ofFormat = themes.filter((t) => t.format === format);
  const builtin = ofFormat.filter((t) => t.builtin);
  const own = ofFormat.filter((t) => !t.builtin);
  const userDefault = ofFormat.find((t) => t.isDefault);
  const current = ofFormat.find((t) => t.id === themeId);
  const value = current ? current.id : DEFAULT_THEME;
  const item = (id: string, name: string, hint?: string) => (
    <MenuCheckItem
      key={id}
      checked={value === id}
      onSelect={() => onChange(id === DEFAULT_THEME ? "" : id)}
    >
      {name}
      {hint && <span className="ml-auto pl-4 text-xs text-muted">{hint}</span>}
    </MenuCheckItem>
  );
  return (
    <>
      <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
        Theme for this diagram
      </div>
      {item(DEFAULT_THEME, "Default", userDefault ? userDefault.name : "None")}
      {builtin.map((t) => item(t.id, t.name))}
      {own.map((t) => item(t.id, t.name))}
      <MenuSeparator />
      <MenuItem icon={<Icon name="gear" size={14} />} onSelect={onEdit}>
        Edit themes…
      </MenuItem>
    </>
  );
}

function ThemeMenu(props: ThemeChoice) {
  const current = props.themes.find((t) => t.format === props.format && t.id === props.themeId);
  return (
    <Menu
      trigger={
        <Button className="h-8 gap-2 px-3 font-medium">
          <span className="text-muted">Theme</span>
          <span className="font-semibold">{current ? current.name : "Default"}</span>
          <Icon name="chevd" size={13} />
        </Button>
      }
    >
      <ThemeItems {...props} />
    </Menu>
  );
}

const toolClass =
  "pointer-events-auto relative size-11 rounded-button border border-line bg-card shadow-menu aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent-fg";

/** The buttons floating over the diagram on a phone. */
function DiagramTools({
  theme,
  changes,
  panel,
  onPanel,
  onFit,
}: {
  theme: ThemeChoice;
  changes: number;
  panel: "customize" | "history" | null;
  onPanel: (name: "customize" | "history") => void;
  onFit: () => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Diagram tools"
      aria-orientation="vertical"
      // A column on the right that wraps leftwards when the diagram area is too short for it.
      className="pointer-events-none absolute inset-3 flex flex-col flex-wrap-reverse content-start gap-2.5"
    >
      <Menu
        trigger={
          <IconButton label="Theme" className={toolClass}>
            <Icon name="drop" size={16} />
          </IconButton>
        }
      >
        <ThemeItems {...theme} />
      </Menu>
      <IconButton
        label="Customize"
        className={toolClass}
        aria-pressed={panel === "customize"}
        onClick={() => onPanel("customize")}
      >
        <Icon name="sliders" size={16} />
        {changes > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-pill bg-accent px-[5px] text-[11px] font-semibold text-white">
            {changes}
          </span>
        )}
      </IconButton>
      <IconButton
        label="History"
        className={toolClass}
        aria-pressed={panel === "history"}
        onClick={() => onPanel("history")}
      >
        <Icon name="hist" size={16} />
      </IconButton>
      <IconButton label="Fit" className={toolClass} onClick={onFit}>
        <Icon name="fit" size={16} />
      </IconButton>
    </div>
  );
}

/** The editor for one diagram. Mount it with `key={id}` so state resets on switch. */
export function DiagramEditor({ id, fallback }: { id: string; fallback?: ReactNode }) {
  const [diagram, setDiagram] = useState<Diagram | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [missing, setMissing] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [source, setSource] = useState("");
  const [status, setStatus] = useState<Status>("saved");
  /** The last good SVG and the source it was rendered from. */
  const [preview, setPreview] = useState<{ svg: string; source: string } | null>(null);
  /** The element clicked in the preview. */
  const [selected, setSelected] = useState<DiagramElement | null>(null);
  /** The same SVG as a file; what the download buttons save. */
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [fit, setFit] = useState(true);
  const [renderError, setRenderError] = useState<string | null>(null);
  /** The one card open beside the preview. */
  const [panel, setPanel] = useState<"customize" | "history" | null>(null);
  const [showShare, setShowShare] = useState(false);
  const [showSaveTheme, setShowSaveTheme] = useState(false);
  const queryClient = useQueryClient();
  const shell = useContext(EditorShellContext);
  const mobile = useSheetEditor();
  // Too short for a sheet with the diagram above it: Customize opens beside the diagram there.
  const short = useIsShortTouch();
  // Phone only. Kept here so that they survive the sheet being put away and the phone rotating.
  const [snap, setSnap] = useState(PEEK);
  /** How much of the window's bottom the code sheet covers. */
  const [covered, setCovered] = useState(0);
  /** The same for the Customize sheet, which takes the code sheet's place. */
  const [customizeCovered, setCustomizeCovered] = useState(0);
  const [fitRequest, setFitRequest] = useState(0);
  const [themes, setThemes] = useState<Theme[]>([]);
  /** The themes as they load: a Mermaid drawing waits for them, the browser applies its theme. */
  const themesLoad = useRef<Promise<Theme[]>>(undefined);
  // The diagram's own theme as the editor sees it; `themeDirty` marks a change not saved yet.
  const [themeId, setThemeId] = useState<string | null>(null);
  const theme = useRef<string | null>(null);
  /** Chooses the renderer; set when the diagram loads and fixed from then on. */
  const format = useRef<Diagram["format"]>("plantuml");
  const themeDirty = useRef(false);
  // The diagram's own style as the editor sees it; `styleDirty` marks a change not saved yet.
  const [style, setStyle] = useState<Style>({});
  const styleRef = useRef<Diagram["style"]>(undefined);
  const styleDirty = useRef(false);

  const version = useRef(0);
  const latest = useRef("");
  /** The text the server holds, as far as we know: `latest` differing from it means unsaved edits. */
  const base = useRef("");
  const saving = useRef(false);
  const conflict = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const renderTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const renderAbort = useRef<AbortController>(undefined);

  const loadThemes = useCallback(() => {
    themesLoad.current ??= listThemes()
      .then((all) => {
        setThemes(all);
        return all;
      })
      .catch(() => {
        themesLoad.current = undefined; // ask again at the next drawing
        return [];
      });
    return themesLoad.current;
  }, []);

  const render = useCallback(
    (text: string) => {
      renderAbort.current?.abort();
      const ctl = new AbortController();
      renderAbort.current = ctl;
      if (!text.trim()) {
        setRenderError(null);
        setPreview(null);
        setPreviewBlob(null);
        return;
      }
      const look = { themeId: theme.current, style: styleRef.current };
      const drawn =
        format.current === "mermaid"
          ? loadThemes().then((all) => {
              const under = themeOf(all, "mermaid", look.themeId)?.preamble ?? "";
              return renderDiagram("mermaid", text, ctl.signal, {
                preamble: buildStylePreamble("mermaid", look.style ?? {}, under),
              });
            })
          : renderDiagram(format.current, text, ctl.signal, look);
      drawn
        .then(async (blob) => {
          const svg = await blob.text();
          if (ctl.signal.aborted) return;
          setRenderError(null);
          setPreviewBlob(blob);
          setPreview({ svg, source: text });
        })
        .catch((err) => {
          if (ctl.signal.aborted) return;
          // keep the last good preview
          setRenderError(err instanceof Error ? err.message : "could not render");
        });
    },
    [loadThemes],
  );

  const save = useCallback(async () => {
    if (saving.current || conflict.current) return;
    const text = latest.current;
    saving.current = true;
    setStatus("saving");
    try {
      const withTheme = themeDirty.current;
      const sentTheme = theme.current;
      const sentStyle = styleDirty.current ? styleRef.current : undefined;
      const saved = await saveDiagram(
        id,
        version.current,
        text,
        withTheme ? sentTheme : undefined,
        sentStyle,
      );
      version.current = saved.version;
      base.current = text;
      setDiagram(saved);
      saving.current = false;
      if (withTheme && theme.current === sentTheme) themeDirty.current = false;
      if (styleRef.current === sentStyle) styleDirty.current = false;
      if (latest.current === text && !themeDirty.current && !styleDirty.current) {
        clearDraft(id);
        setStatus("saved");
      } else {
        void save();
      }
    } catch (err) {
      saving.current = false;
      if (err instanceof ApiError && err.status === 409) {
        conflict.current = true;
        setStatus("conflict");
      } else {
        setStatus("error");
        saveTimer.current = setTimeout(() => void save(), RETRY_DELAY_MS);
      }
    }
  }, [id]);

  const apply = useCallback(
    (d: Diagram) => {
      version.current = d.version;
      base.current = d.source;
      latest.current = d.source;
      theme.current = d.themeId;
      styleRef.current = d.style;
      themeDirty.current = false;
      styleDirty.current = false;
      setThemeId(d.themeId);
      setStyle(d.style ?? {});
      setDiagram(d);
      setSource(d.source);
      clearDraft(id);
      conflict.current = false;
      setStatus("saved");
      render(d.source);
    },
    [id, render],
  );

  useEffect(() => {
    let live = true;
    getDiagram(id)
      .then((d) => {
        if (!live) return;
        format.current = d.format;
        version.current = d.version;
        theme.current = d.themeId;
        styleRef.current = d.style;
        setThemeId(d.themeId);
        setStyle(d.style ?? {});
        base.current = d.source;
        setDiagram(d);
        const draft = readDraft(id);
        const text = draft !== null && draft !== d.source ? draft : d.source;
        latest.current = text;
        setSource(text);
        render(text);
        if (text !== d.source) {
          setStatus("unsaved");
          saveTimer.current = setTimeout(() => void save(), SAVE_DELAY_MS);
        }
      })
      .catch((e) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 404) setMissing(true);
        else setLoadError(true);
      });
    return () => {
      live = false;
      clearTimeout(saveTimer.current);
      clearTimeout(renderTimer.current);
      renderAbort.current?.abort();
    };
  }, [id, render, save]);

  /** A change made elsewhere (the agent, another tab): apply it, or flag a conflict if I have unsaved edits. */
  useEffect(
    () =>
      onLiveChange((change) => {
        if (change !== "resync") {
          if (change.type === "diagram" && change.id === id && change.action === "deleted") {
            // Removed outside the app: keep what is on screen, but saving would only fail.
            clearTimeout(saveTimer.current);
            conflict.current = true;
            setRemoved(true);
            return;
          }
          if (change.type !== "diagram" || change.id !== id || change.action !== "updated") return;
          if (change.version !== undefined && change.version <= version.current) return; // my own save
        }
        if (saving.current) return; // my save is in flight: its result decides
        getDiagram(id)
          .then((server) => {
            if (server.version <= version.current) return;
            const clean = !themeDirty.current && !styleDirty.current;
            if (latest.current === base.current && clean) {
              apply(server);
            } else {
              clearTimeout(saveTimer.current);
              conflict.current = true;
              setStatus("conflict");
            }
          })
          .catch(() => {});
      }),
    [id, apply],
  );

  useEffect(() => {
    void loadThemes();
  }, [loadThemes]);

  const onChange = (text: string) => {
    if (text === latest.current) return;
    latest.current = text;
    setSource(text);
    writeDraft(id, text);
    clearTimeout(renderTimer.current);
    renderTimer.current = setTimeout(() => render(text), RENDER_DELAY_MS);
    queueSave();
  };

  /** Autosaves after a pause; a pending conflict waits for the user's choice instead. */
  const queueSave = () => {
    if (conflict.current) return;
    setStatus("unsaved");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void save(), SAVE_DELAY_MS);
  };

  /** Sets the diagram's own theme ("" = none, so the default applies); saved with the next save. */
  const onThemeChange = (value: string) => {
    const next = value === "" ? null : value;
    theme.current = next;
    themeDirty.current = true;
    setThemeId(next);
    clearTimeout(renderTimer.current);
    render(latest.current);
    queueSave();
  };

  /** Replaces the diagram's own style: previewed, then saved, like typing. */
  const onStyleChange = (next: Style) => {
    styleRef.current = next;
    styleDirty.current = true;
    setStyle(next);
    clearTimeout(renderTimer.current);
    renderTimer.current = setTimeout(() => render(latest.current), RENDER_DELAY_MS);
    queueSave();
  };

  /**
   * Makes a theme of the current theme's text plus this diagram's changes, then moves the diagram
   * to it with no changes of its own: the same preamble, so it renders the same.
   */
  const saveAsTheme = async (format: Diagram["format"], name: string) => {
    // Read again: the theme may have been edited, or the name taken, since the editor opened.
    const all = await listThemes();
    if (all.some((t) => t.name.trim().toLowerCase() === name.toLowerCase())) {
      throw new Error("A theme with this name already exists");
    }
    const current = themeOf(all, format, theme.current);
    const own = styleRef.current ?? {};
    const preamble = buildStylePreamble(format, own, current?.preamble ?? "");
    if (preamble.length > MAX_PREAMBLE_LENGTH) {
      throw new Error(
        `The theme would be too long (max ${MAX_PREAMBLE_LENGTH.toLocaleString("en-US")} characters)`,
      );
    }
    const created = await createTheme({ name, format, preamble, isDefault: false });
    setThemes([...all, created]);
    themesLoad.current = Promise.resolve([...all, created]);
    void queryClient.invalidateQueries({ queryKey: ["themes"] });
    styleRef.current = {};
    styleDirty.current = true;
    setStyle({});
    onThemeChange(created.id);
    // Save at once: leaving now would keep the diagram on its old theme.
    if (!conflict.current) {
      clearTimeout(saveTimer.current);
      void save();
    }
  };

  const reload = () =>
    getDiagram(id)
      .then(apply)
      .catch(() => setStatus("error"));

  /** Keep my text: adopt the server's version number, then save over it on purpose. */
  const keepMine = async () => {
    try {
      const server = await getDiagram(id);
      version.current = server.version;
      // An untouched style is not sent, so the server's stays: show it.
      if (!styleDirty.current) {
        styleRef.current = server.style;
        setStyle(server.style ?? {});
      }
      render(latest.current);
      conflict.current = false;
      void save();
    } catch {
      setStatus("error");
    }
  };

  const restore = async (v: number) => {
    clearTimeout(saveTimer.current);
    try {
      apply(await restoreRevision(id, v, version.current));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        conflict.current = true;
        setStatus("conflict");
      } else setStatus("error");
    }
  };

  // After a render error the shown image is out of date: a PlantUML one is not offered. A Mermaid
  // diagram exports the last good drawing.
  const exportable = renderError && diagram?.format !== "mermaid" ? null : previewBlob;
  const nothingToExport = diagram?.format === "mermaid" && !!renderError && !previewBlob;
  const exporter = useExport(diagram?.title ?? "", exportable);

  if (missing) return <>{fallback ?? null}</>;
  if (loadError) return <p role="alert">Could not load the diagram.</p>;
  if (!diagram) return null;

  const mermaid = diagram.format === "mermaid";
  const applied = themeOf(themes, diagram.format, themeId);
  const changes = Object.keys(style).length;
  const toggle = (name: "customize" | "history") => setPanel((p) => (p === name ? null : name));
  const themeStyle = () => (applied ? themeStyleOf(diagram.format, applied.preamble) : {});
  const locked = removed || status === "conflict";
  // Looked up in the text as it is now, so an edit never drops what was typed since the render.
  const located =
    selected?.kind === "component" && preview
      ? locateElement(source, {
          name: selected.name,
          sourceLine: selected.sourceLine,
          rendered: preview.source,
        })
      : null;
  const onElement = (element: DiagramElement | null) => {
    setSelected(element);
    if (element?.kind !== "component" || !preview) return;
    const found = locateElement(latest.current, {
      name: element.name,
      sourceLine: element.sourceLine,
      rendered: preview.source,
    });
    if (found.kind === "unsupported") {
      setSelected(null);
      setPanel("customize");
    }
  };

  const scopesOf = (element: DiagramElement): PopoverScope[] => {
    if (element.kind === "component") {
      const found = located?.kind === "component" ? located : null;
      return componentScopes(
        found && readColors(source, found),
        (colors) => found && onChange(writeColors(latest.current, found, colors)),
        style,
        themeStyle(),
        onStyleChange,
      );
    }
    const look = { ...themeStyle(), ...style };
    if (element.kind === "node") return nodeScopes(source, element.name, look, onChange);
    if (element.kind === "edge") {
      return edgeScopes(source, element.linkIndex as number, look, onChange);
    }
    return participantScopes(style, themeStyle(), onStyleChange);
  };
  const badgeOf = (element: DiagramElement) =>
    ({
      component: located?.kind === "component" && located.interface ? "Interface" : "Component",
      node: "Flowchart node",
      edge: "Flowchart edge",
      participant: "Participant",
    })[element.kind];
  // Edges are numbered as drawn: until the drawing has caught up, a number could name another.
  const outdated = selected?.kind === "edge" && !!preview && !sameDrawing(source, preview.source);

  const themeChoice: ThemeChoice = {
    themes,
    format: diagram.format,
    themeId,
    onChange: onThemeChange,
    onEdit: shell.onEditThemes,
  };

  const mobileHeader: ReactNode = (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-base font-semibold tracking-tight text-ink">
          {diagram.title}
        </h2>
        <SaveState status={status} />
      </div>
      {!shell.local && (
        <IconButton
          label="Share"
          className="size-11 shrink-0 rounded-button !bg-accent !text-white"
          onClick={() => setShowShare(true)}
        >
          <Icon name="share" />
        </IconButton>
      )}
      <Menu
        trigger={
          <IconButton label="More actions" className="size-11 shrink-0 border border-line bg-card">
            <Icon name="dots" size={20} />
          </IconButton>
        }
      >
        <MenuItem icon={<Icon name="drop" size={14} />} onSelect={() => toggle("customize")}>
          {panel === "customize" ? "Close Customize" : "Customize"}
          {changes > 0 && <span className="ml-auto pl-4 text-xs text-muted">{changes}</span>}
        </MenuItem>
        <MenuItem icon={<Icon name="hist" size={14} />} onSelect={() => toggle("history")}>
          {panel === "history" ? "Close History" : "History"}
        </MenuItem>
        {nothingToExport && <MenuLabel>Nothing to export</MenuLabel>}
        {mermaid && (
          <MenuItem
            icon={<Icon name="copy" size={14} />}
            disabled={!exportable}
            onSelect={exporter.copyPng}
          >
            Copy image
          </MenuItem>
        )}
        <MenuItem
          icon={<Icon name="down" size={14} />}
          disabled={!exportable}
          onSelect={exporter.saveSvg}
        >
          Download SVG
        </MenuItem>
        <MenuItem
          icon={<Icon name="down" size={14} />}
          disabled={!exportable}
          onSelect={exporter.savePng}
        >
          Download PNG
        </MenuItem>
        <MenuSeparator />
        <ThemeItems {...themeChoice} />
      </Menu>
    </div>
  );

  const header: ReactNode = mobile ? (
    mobileHeader
  ) : (
    <div className="flex min-w-0 flex-1 items-center gap-3.5">
      <h2 className="truncate text-lg font-semibold tracking-tight text-ink">{diagram.title}</h2>
      <SaveState status={status} />
      <div className="ml-auto flex items-center gap-2">
        <ThemeMenu {...themeChoice} />
        <Button
          className={`h-8 px-3 font-medium ${panel === "customize" ? "!border-accent !bg-accent-soft !text-accent-fg" : ""}`}
          aria-pressed={panel === "customize"}
          onClick={() => toggle("customize")}
        >
          <Icon name="drop" size={14} />
          Customize
          {changes > 0 && (
            <span className="flex h-[17px] min-w-[17px] items-center justify-center rounded-pill bg-accent px-[5px] text-[11px] font-semibold text-white">
              {changes}
            </span>
          )}
        </Button>
        <Button
          className="h-8 px-3 font-medium"
          aria-pressed={panel === "history"}
          onClick={() => toggle("history")}
        >
          <Icon name="hist" size={14} />
          History
        </Button>
        {!shell.local && (
          <Button
            variant="primary"
            className="h-8 px-3 font-medium"
            onClick={() => setShowShare(true)}
          >
            <Icon name="share" size={14} />
            Share
          </Button>
        )}
      </div>
    </div>
  );

  // The Customize panel needs the code sheet's room; History is a modal sheet over it.
  const codeSheet = mobile && panel !== "customize";
  const customizeSheet = mobile && !short && panel === "customize";
  const historySheet = mobile && panel === "history";
  const sheetCovers = codeSheet ? covered : customizeSheet ? customizeCovered : 0;
  const notices = (
    <>
      {removed && (
        <div
          role="alert"
          className="mb-3 rounded-row border border-line bg-card px-3 py-2 text-[13px] text-ink"
        >
          This diagram was deleted outside the app. Your text is still here; copy it before leaving.
        </div>
      )}
      {status === "conflict" && !removed && (
        <div
          role="alert"
          className="mb-3 flex items-center gap-3 max-md:flex-wrap rounded-row border border-danger bg-card px-3 py-2 text-[13px] text-ink"
        >
          <span>This diagram was changed elsewhere.</span>
          <Button onClick={() => void reload()}>Reload theirs</Button>
          <Button onClick={() => void keepMine()}>Keep mine</Button>
        </div>
      )}
    </>
  );

  const errorClass = `border-b border-line px-4 py-2 text-[13px] text-danger ${
    mermaid ? "max-h-32 shrink-0 overflow-auto whitespace-pre-wrap break-words font-mono" : ""
  }`;
  const diagramView = preview ? (
    <InlineDiagram
      svg={preview.svg}
      keepStyle={mermaid}
      // On a phone PanZoom does the fitting.
      fit={!mobile && fit}
      selected={selected ? keyOf(selected) : null}
      onSelect={onElement}
      onUnsupported={() => setPanel("customize")}
    >
      {(frame) =>
        selected &&
        (selected.kind !== "component" || (located && located.kind !== "unsupported")) && (
          <ElementPopover
            key={keyOf(selected)}
            frame={frame}
            label={selected.label}
            badge={badgeOf(selected)}
            scopes={scopesOf(selected)}
            disabled={locked || renderError !== null || outdated}
            onClose={() => setSelected(null)}
            bottomInset={sheetCovers}
          />
        )
      }
    </InlineDiagram>
  ) : (
    !renderError && <p className="text-muted">Nothing to render yet.</p>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {shell.headerSlot ? (
        createPortal(header, shell.headerSlot)
      ) : (
        <div className="flex h-[60px] shrink-0 items-center">{header}</div>
      )}
      {showShare && (
        <ShareDialog diagramId={id} format={diagram.format} onClose={() => setShowShare(false)} />
      )}
      {showSaveTheme && (
        <SaveThemeDialog
          onClose={() => setShowSaveTheme(false)}
          onSave={(name) => saveAsTheme(diagram.format, name)}
        />
      )}
      {!historySheet && !(codeSheet && snap === FULL) && notices}
      <div
        className={`flex min-h-0 flex-1 gap-4 max-md:gap-3 max-md:overflow-y-auto ${
          short && panel === "customize" ? "" : "max-md:flex-col"
        }`}
        // The diagram stays above the sheet; at full there is nothing to stay above.
        style={sheetCovers ? { marginBottom: sheetCovers } : undefined}
      >
        {mobile ? (
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-line bg-card">
            {renderError && (
              <p role="alert" className={errorClass}>
                {renderError}
              </p>
            )}
            {exporter.error && (
              <p role="alert" className="border-b border-line px-4 py-2 text-[13px] text-danger">
                {exporter.error}
              </p>
            )}
            <div className="relative flex min-h-0 flex-1 flex-col">
              <PanZoom fitRequest={fitRequest} onGesture={() => setSelected(null)}>
                {diagramView}
              </PanZoom>
              {/* The Customize sheet leaves too little room for them: the diagram gets it. */}
              {!customizeSheet && (
                <DiagramTools
                  theme={themeChoice}
                  changes={changes}
                  panel={panel}
                  onPanel={toggle}
                  onFit={() => {
                    setSelected(null);
                    setFitRequest((n) => n + 1);
                  }}
                />
              )}
            </div>
          </div>
        ) : (
          <>
            <Card
              label="Source"
              className={`min-w-0 max-md:h-[40dvh] max-md:w-full max-md:flex-none ${panel === "customize" ? "w-[300px]" : "flex-1"}`}
            >
              <SourceEditor format={diagram.format} value={source} onChange={onChange} />
            </Card>
            <Card
              label="Preview"
              className="min-w-0 flex-[1.05] max-md:h-[55dvh] max-md:flex-none"
              actions={
                <div className="ml-auto flex items-center gap-3">
                  {preview && panel === null && (
                    <span className="text-[12px] text-muted">Click an element to style it</span>
                  )}
                  <PreviewToolbar
                    title={diagram.title}
                    svg={exportable}
                    copy={mermaid}
                    empty={nothingToExport}
                    fit={fit}
                    onFit={() => setFit((f) => !f)}
                  />
                </div>
              }
            >
              <div className="flex h-full flex-col overflow-auto">
                {renderError && (
                  <p role="alert" className={errorClass}>
                    {renderError}
                  </p>
                )}
                {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the popover */}
                {/* biome-ignore lint/a11y/noStaticElementInteractions: clicking the background closes it */}
                <div
                  className="flex flex-1 items-center justify-center p-4"
                  onClick={(e) => e.target === e.currentTarget && setSelected(null)}
                  style={{
                    backgroundImage: "radial-gradient(var(--line) 1px, transparent 1px)",
                    backgroundSize: "18px 18px",
                  }}
                >
                  {diagramView}
                </div>
              </div>
            </Card>
          </>
        )}
        {panel === "customize" && (
          <CustomizePanel
            format={diagram.format}
            themeName={applied?.name}
            base={themeStyle()}
            style={style}
            onChange={onStyleChange}
            blocked={renderError}
            onRetry={() => render(latest.current)}
            onSaveAsTheme={() => setShowSaveTheme(true)}
            disabled={locked}
            onClose={() => setPanel(null)}
            touch={mobile}
            onSheetHeight={mobile && !short ? setCustomizeCovered : undefined}
          />
        )}
        {panel === "history" && !mobile && (
          <HistoryPanel
            diagramId={id}
            format={diagram.format}
            currentVersion={diagram.version}
            onRestore={(v) => void restore(v)}
          />
        )}
      </div>
      {codeSheet && (
        <CodeSheet
          format={diagram.format}
          source={source}
          onChange={onChange}
          snap={snap}
          onSnapChange={setSnap}
          onHeightChange={(px) => {
            if (snap !== FULL) setCovered(px);
          }}
          saveState={<SaveState status={status} live={false} />}
          notices={notices}
        />
      )}
      {/* After the code sheet, so it is the layer on top. */}
      {historySheet && (
        <HistorySheet
          diagramId={id}
          format={diagram.format}
          currentVersion={diagram.version}
          onRestore={(v) => void restore(v)}
          onClose={() => setPanel(null)}
          saveState={<SaveState status={status} />}
          notices={notices}
        />
      )}
    </div>
  );
}
