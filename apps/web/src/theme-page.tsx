import {
  type DiagramFormat,
  MAX_PREAMBLE_LENGTH,
  type Style,
  THEMES,
  type Theme,
} from "@diagrams/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import * as api from "./api";
import { parseMermaidTheme } from "./mermaid-theme";
import { MobileHeader } from "./mobile-header";
import { buildStylePreamble, parseStylePreamble, themeStyleOf } from "./style-format";
import { StylePanel } from "./style-panel";
import { type SampleType, ThemeSample } from "./theme-sample";
import {
  Badge,
  Button,
  Card,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  ConfirmDialog,
  Field,
  Icon,
  inputClass,
  MenuItem,
  Segmented,
  Select,
  SelectItem,
  Toggle,
} from "./ui";
import { useUnsavedGuard } from "./unsaved";
import { useIsMobile } from "./use-mobile";

const FORMAT_NAMES: Record<DiagramFormat, string> = { plantuml: "PlantUML", mermaid: "Mermaid" };

/** What a broken Mermaid theme says; undefined for a good one. */
function directiveError(format: DiagramFormat, preamble: string): string | undefined {
  if (format !== "mermaid") return undefined;
  try {
    parseMermaidTheme(preamble);
  } catch (err) {
    return (err as Error).message;
  }
}

const countLabel = (n: number) => `Used by ${n} diagram${n === 1 ? "" : "s"}`;

function validate(name: string, preamble: string): { name?: string; preamble?: string } {
  return {
    ...(name.trim() ? {} : { name: "Name is required" }),
    ...(preamble.length > MAX_PREAMBLE_LENGTH
      ? {
          preamble: `Preamble is too long (max ${MAX_PREAMBLE_LENGTH.toLocaleString("en-US")} characters)`,
        }
      : {}),
  };
}

/** The footer's words for the lines the pickers do not show; nobody "wrote" a built-in's. */
function keptNote(n: number, readOnly: boolean) {
  const [lines, are, they] = n === 1 ? ["line", "is", "it is"] : ["lines", "are", "they are"];
  return readOnly
    ? `${n} ${lines} of this theme ${are} only shown in Code`
    : `${n} ${lines} you wrote in Code ${are} kept as ${they}`;
}

/**
 * The theme's text as pickers or as code. Both edit the one preamble string, so switching loses
 * nothing; a picker rewrites it with its recognised lines gathered in the marked block.
 */
function StyleCard({
  format,
  preamble,
  onChange,
  readOnly,
}: {
  format: DiagramFormat;
  preamble: string;
  onChange: (preamble: string) => void;
  readOnly: boolean;
}) {
  const mermaid = format === "mermaid";
  const [tab, setTab] = useState("visual");
  const mobile = useIsMobile();
  const { style, kept } = parseStylePreamble(format, preamble);
  // Mermaid's pickers leave the theme's own directives alone, so show what those set under them.
  const under = mermaid ? themeStyleOf(format, kept) : {};
  const keptLines = kept.split("\n").filter((l) => l.trim()).length;
  const change = (next: Style) => onChange(buildStylePreamble(format, next, kept));
  return (
    <Card
      label="Style"
      className="min-h-0 max-md:order-3 max-md:min-h-[220px] max-md:flex-1 max-md:[&>header]:hidden"
    >
      <div data-touch={mobile || undefined} className="flex h-full min-h-0 flex-col">
        <div className="flex h-[46px] shrink-0 items-center justify-between gap-3 border-b border-line px-4 max-md:h-auto max-md:px-2 max-md:py-1.5">
          <Segmented
            label="Style editor"
            value={tab}
            onValueChange={setTab}
            options={[
              { value: "visual", label: "Visual" },
              { value: "code", label: "Code" },
            ]}
          />
          <span className="text-xs text-muted max-md:hidden">
            {mermaid
              ? "Everything here becomes a Mermaid init block"
              : "Everything here becomes PlantUML"}
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {tab === "visual" ? (
            <StylePanel
              format={format}
              style={style}
              base={Object.keys(under).length > 0 ? under : undefined}
              onChange={change}
              disabled={readOnly}
            />
          ) : readOnly ? (
            <pre className="p-4 font-mono text-[13px] leading-[22px] text-ink">{preamble}</pre>
          ) : (
            <textarea
              aria-label="Theme preamble"
              spellCheck={false}
              className="block h-full min-h-[240px] w-full resize-none bg-card p-4 font-mono text-[13px] leading-[22px] text-ink focus-visible:outline-none max-md:min-h-0 max-md:text-base"
              value={preamble}
              onChange={(e) => onChange(e.target.value)}
            />
          )}
        </div>
        {tab === "code" && mermaid && !readOnly && (
          <div className="flex min-h-11 shrink-0 items-center gap-2.5 border-t border-line bg-sidebar px-4 text-[12.5px] text-muted">
            <Icon name="code" size={15} className="shrink-0 text-accent-fg" />
            <span>Visual edits only what is between the markers</span>
            <button
              type="button"
              className="ml-auto shrink-0 font-semibold text-accent-fg max-md:min-h-11 focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => setTab("visual")}
            >
              Open Visual
            </button>
          </div>
        )}
        {tab === "visual" && keptLines > 0 && (
          <div className="flex min-h-11 shrink-0 items-center gap-2.5 border-t border-line bg-sidebar px-4 text-[12.5px] text-muted">
            <Icon name="code" size={15} className="shrink-0 text-accent-fg" />
            <span>{keptNote(keptLines, readOnly)}</span>
            <button
              type="button"
              className="ml-auto shrink-0 font-semibold text-accent-fg max-md:min-h-11 focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => setTab("code")}
            >
              View in Code
            </button>
          </div>
        )}
      </div>
    </Card>
  );
}

function SampleCard({ format, preamble }: { format: DiagramFormat; preamble: string }) {
  const [type, setType] = useState<SampleType>("component");
  return (
    <Card
      label="Live sample"
      className="min-h-0 max-md:order-1 max-md:h-[max(200px,30dvh)] max-md:shrink-0 max-md:[&>header]:py-0.5 max-md:[&>header]:pr-1.5"
      actions={
        <Segmented
          label="Sample diagram type"
          value={type}
          onValueChange={(v) => setType(v as SampleType)}
          options={
            format === "mermaid"
              ? [
                  { value: "component", label: "Flowchart" },
                  { value: "sequence", label: "Sequence" },
                ]
              : [
                  { value: "component", label: "Component" },
                  { value: "sequence", label: "Sequence" },
                  { value: "flow", label: "Flow" },
                ]
          }
        />
      }
    >
      <ThemeSample format={format} preamble={preamble} type={type} />
    </Card>
  );
}

function ThemeEditor({ theme, usedBy }: { theme: Theme; usedBy: number | null }) {
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const [name, setName] = useState(theme.name);
  const [preamble, setPreamble] = useState(theme.preamble);
  const [problem, setProblem] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const mobile = useIsMobile();
  // On a phone the details are one row until asked for.
  const [detailsOpen, setDetailsOpen] = useState(!mobile);
  const readOnly = theme.builtin;
  // Each format has a default of its own.
  const defaultLabel =
    theme.format === "mermaid" ? "Default for new Mermaid diagrams" : "Default for new diagrams";

  const dirty = !readOnly && (name !== theme.name || preamble !== theme.preamble);
  useUnsavedGuard(dirty);
  const errors = validate(name, preamble);
  const invalid = Object.keys(errors).length > 0;

  const refresh = () => qc.invalidateQueries({ queryKey: ["themes"] });
  const fail = (e: Error) => setProblem(e.message);

  const save = useMutation({
    mutationFn: () => api.updateTheme(theme.id, { name: name.trim(), preamble }),
    onSuccess: async (saved) => {
      setProblem(null);
      setTried(false);
      setName(saved.name);
      await refresh();
    },
    onError: fail,
  });
  const setDefault = useMutation({
    mutationFn: (isDefault: boolean) => api.updateTheme(theme.id, { isDefault }),
    onSuccess: () => {
      setProblem(null);
      return refresh();
    },
    onError: fail,
  });
  const duplicate = useMutation({
    mutationFn: () =>
      api.createTheme({
        name: `${theme.name} copy`.slice(0, 100),
        format: theme.format,
        preamble: theme.preamble,
        isDefault: false,
      }),
    onSuccess: async (copy) => {
      await refresh();
      navigate(`/themes/${encodeURIComponent(copy.id)}`);
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => api.deleteTheme(theme.id),
    onSuccess: async () => {
      await refresh();
      navigate("/");
    },
    onError: fail,
  });

  const onSave = () => {
    setTried(true);
    if (errors.name) setDetailsOpen(true);
    // A broken directive would stop every diagram of the theme from being drawn. The sample
    // says what is wrong with it.
    if (invalid || directiveError(theme.format, preamble)) return;
    save.mutate();
  };

  const state = save.isPending ? "Saving…" : dirty ? "Unsaved changes" : "Saved";

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 max-md:gap-2.5">
      {mobile ? (
        <MobileHeader
          title={theme.name}
          status={
            readOnly ? (
              <p className="text-xs text-muted">Built-in theme</p>
            ) : (
              <span
                role="status"
                className={`flex items-center gap-1 text-xs font-medium ${dirty ? "text-muted" : "text-success"}`}
              >
                {state}
              </span>
            )
          }
          action={
            readOnly ? (
              <Button
                className="h-11 shrink-0"
                onClick={() => duplicate.mutate()}
                disabled={duplicate.isPending}
              >
                Duplicate
              </Button>
            ) : (
              <Button
                variant="primary"
                className="h-11 min-w-[68px] shrink-0"
                onClick={onSave}
                disabled={save.isPending || !dirty}
              >
                Save
              </Button>
            )
          }
          menu={
            readOnly ? undefined : (
              <MenuItem danger onSelect={() => setConfirmDelete(true)}>
                Delete
              </MenuItem>
            )
          }
        />
      ) : (
        <div className="flex shrink-0 items-center gap-3.5">
          <h2 className="truncate text-lg font-semibold text-ink">{theme.name}</h2>
          <Badge tone="accent">Theme</Badge>
          {theme.format === "mermaid" && <Badge>Mermaid</Badge>}
          {!readOnly && (
            <span
              role="status"
              className={`flex items-center gap-1 text-[12.5px] font-medium ${dirty ? "text-muted" : "text-success"}`}
            >
              {!dirty && !save.isPending && <Icon name="check" size={13} />}
              {state}
            </span>
          )}
          <span className="ml-auto flex items-center gap-2">
            {readOnly ? (
              <Button onClick={() => duplicate.mutate()} disabled={duplicate.isPending}>
                Duplicate
              </Button>
            ) : (
              <>
                <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                  Delete
                </Button>
                <Button variant="primary" onClick={onSave} disabled={save.isPending || !dirty}>
                  Save
                </Button>
              </>
            )}
          </span>
        </div>
      )}
      {problem && (
        <p role="alert" className="shrink-0 text-[13px] text-danger">
          {problem}
        </p>
      )}

      <Collapsible
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        className="shrink-0 max-md:order-2"
      >
        <div className="flex items-end gap-5 rounded-card border border-line bg-card px-4 py-3.5 shadow-card max-md:flex-col max-md:items-stretch max-md:gap-0 max-md:py-0">
          <CollapsibleContent className="flex flex-1 items-end gap-5 max-md:max-h-[30dvh] max-md:flex-none max-md:flex-col max-md:items-stretch max-md:gap-3 max-md:overflow-y-auto max-md:px-0.5 max-md:pb-3.5">
            {!readOnly && (
              <div className="w-60 max-md:w-full max-md:shrink-0">
                <Field label="Name">
                  {(id) => (
                    <input
                      id={id}
                      className={inputClass}
                      value={name}
                      aria-invalid={tried && !!errors.name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  )}
                </Field>
              </div>
            )}
            <div className="w-40 max-md:w-full max-md:shrink-0">
              <Field label="Format">
                {(id) => (
                  // Fixed once created: diagrams of the format may already use the theme.
                  <Select id={id} value={theme.format} onValueChange={() => {}} disabled>
                    {Object.entries(FORMAT_NAMES).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <div className="flex h-[34px] items-center gap-2.5 text-[13.5px] text-ink max-md:h-11 max-md:shrink-0">
              <Toggle
                label={defaultLabel}
                checked={theme.isDefault}
                disabled={setDefault.isPending}
                onCheckedChange={(v) => setDefault.mutate(v)}
              />
              {defaultLabel}
            </div>
            <span className="ml-auto flex h-[34px] items-center text-[12.5px] text-muted">
              {usedBy === null ? "" : countLabel(usedBy)}
            </span>
          </CollapsibleContent>
          <CollapsibleTrigger className="ml-auto flex h-[34px] items-center gap-1.5 border-l border-line pl-4 text-[12.5px] font-semibold text-muted max-md:order-first max-md:ml-0 max-md:h-11 max-md:justify-between max-md:border-l-0 max-md:pl-0">
            Details
            <Icon
              name={mobile ? (detailsOpen ? "chevd" : "chev") : detailsOpen ? "up" : "down"}
              size={14}
            />
          </CollapsibleTrigger>
        </div>
      </Collapsible>
      {tried && errors.name && (
        <p role="alert" className="text-[13px] text-danger max-md:order-2">
          {errors.name}
        </p>
      )}
      {errors.preamble && (
        <p role="alert" className="text-[13px] text-danger max-md:order-2">
          {errors.preamble}
        </p>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,470px)_minmax(300px,1fr)] gap-4 max-md:contents">
        <StyleCard
          format={theme.format}
          preamble={readOnly ? theme.preamble : preamble}
          onChange={setPreamble}
          readOnly={readOnly}
        />
        <SampleCard format={theme.format} preamble={readOnly ? theme.preamble : preamble} />
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this theme?"
        description={`“${theme.name}” will be deleted. Themes used by diagrams cannot be deleted.`}
        confirmLabel="Delete theme"
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}

/** `/themes/:id`: edit one theme with a live sample; built-ins are read-only. */
export function ThemePage({ id }: { id: string }) {
  const themes = useQuery({ queryKey: ["themes"], queryFn: api.listThemes });
  const diagrams = useQuery({ queryKey: ["diagrams"], queryFn: api.listDiagrams });
  if (themes.isPending) return <p className="text-muted">Loading theme…</p>;
  if (themes.isError) return <p role="alert">Could not load themes.</p>;
  const theme = themes.data.find((t) => t.id === id);
  if (!theme) return <p className="text-muted">Theme not found.</p>;
  const usedBy = diagrams.data ? diagrams.data.filter((d) => d.themeId === id).length : null;
  return <ThemeEditor key={theme.id} theme={theme} usedBy={usedBy} />;
}

/** What a new theme starts with. A Mermaid one shows the shape of the directive to edit. */
const NEW_PREAMBLE: Record<DiagramFormat, string> = {
  plantuml: "skinparam shadowing false",
  mermaid: THEMES.find((t) => t.id === "mermaid-plain")?.preamble ?? "",
};

/** `/themes/new` (`?format=mermaid` for a Mermaid one): creates a theme, then opens it. */
export function NewThemePage() {
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const [problem, setProblem] = useState<string | null>(null);
  const started = useRef(false);
  const format =
    new URLSearchParams(useSearch()).get("format") === "mermaid" ? "mermaid" : "plantuml";
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api
      .createTheme({
        name: "New theme",
        format,
        preamble: NEW_PREAMBLE[format],
        isDefault: false,
      })
      .then(async (t) => {
        await qc.invalidateQueries({ queryKey: ["themes"] });
        navigate(`/themes/${encodeURIComponent(t.id)}`, { replace: true });
      })
      .catch((e: Error) => setProblem(e.message));
  }, [qc, navigate, format]);
  return problem ? <p role="alert">{problem}</p> : <p className="text-muted">Creating theme…</p>;
}
