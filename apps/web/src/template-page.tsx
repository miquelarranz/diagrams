import type { DiagramFormat, Template } from "@diagrams/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import * as api from "./api";
import { rememberFormat } from "./format";
import { MobileHeader } from "./mobile-header";
import { renderDiagram } from "./render-diagram";
import { SourceEditor } from "./source-editor";
import { LANGUAGES } from "./source-languages";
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
  Select,
  SelectItem,
  Toggle,
} from "./ui";
import { useUnsavedGuard } from "./unsaved";
import { useIsMobile } from "./use-mobile";

export const TEMPLATE_RENDER_DELAY_MS = 400;
export const DUPLICATE_NAME_MESSAGE = "A template with this name already exists";

const NEW_SOURCE: Record<DiagramFormat, string> = {
  plantuml: `@startuml
component "Web app" as UI
component "API" as API
UI --> API : requests
@enduml
`,
  mermaid: `flowchart LR
  UI[Web app] -->|requests| API[API]
`,
};

/** "<base>", then "<base> 2", "<base> 3"… until the name is free (compared as the API does). */
export function freeName(base: string, taken: string[], numbered = false): string {
  const key = (n: string) => n.trim().toLowerCase();
  const used = new Set(taken.map(key));
  const candidate = (n: number) => (n === 1 && !numbered ? base : `${base} ${n}`);
  let n = 1;
  while (used.has(key(candidate(n)))) n++;
  return candidate(n);
}

const isDuplicate = (e: unknown) =>
  e instanceof api.ApiError && (e.status === 409 || e.code === "duplicate_template_name");

/** Creates the template under a free name, retrying when another tab took it meanwhile. */
async function createWithFreeName(
  base: string,
  taken: string[],
  rest: { title: string; source: string; format: DiagramFormat },
): Promise<Template> {
  let names = taken;
  for (let attempt = 0; ; attempt++) {
    const name = freeName(base, names);
    try {
      return await api.createTemplate({ name, ...rest, isDefault: false });
    } catch (e) {
      if (!isDuplicate(e) || attempt >= 5) throw e;
      names = [...names, name];
    }
  }
}

/** `/templates/new[?format=mermaid]`: makes a template and replaces itself with its page. */
export function NewTemplate() {
  const [, navigate] = useLocation();
  const client = useQueryClient();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  const format =
    new URLSearchParams(useSearch()).get("format") === "mermaid" ? "mermaid" : "plantuml";
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api
      .listTemplates()
      .then((all) =>
        createWithFreeName(
          "New template",
          all.map((t) => t.name),
          { title: "New diagram", source: NEW_SOURCE[format], format },
        ),
      )
      .then((t) => {
        void client.invalidateQueries({ queryKey: ["templates"] });
        navigate(`/templates/${encodeURIComponent(t.id)}`, { replace: true });
      })
      .catch(() => setFailed(true));
  }, [client, navigate, format]);
  return failed ? <p role="alert">Could not create the template.</p> : null;
}

/** `/templates/:id`. */
export function TemplatePage({ id }: { id: string }) {
  const templates = useQuery({ queryKey: ["templates"], queryFn: api.listTemplates });
  if (templates.isPending) return null;
  if (templates.isError) return <p role="alert">Could not load the template.</p>;
  const template = templates.data.find((t) => t.id === id);
  if (!template) return <p role="alert">This template does not exist.</p>;
  return (
    <TemplateEditor
      key={template.id}
      template={template}
      others={templates.data.filter((t) => t.id !== id).map((t) => t.name)}
      allNames={templates.data.map((t) => t.name)}
    />
  );
}

/** `preamble` is the theme text for Mermaid; the API applies PlantUML themes itself. */
function Preview({
  format,
  source,
  preamble,
}: {
  format: DiagramFormat;
  source: string;
  preamble?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    let made: string | null = null;
    const timer = setTimeout(() => {
      renderDiagram(format, source, ctl.signal, { preamble })
        .then((blob) => {
          made = URL.createObjectURL(blob);
          setError(null);
          setUrl(made);
        })
        .catch((e) => {
          if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : "could not render");
        });
    }, TEMPLATE_RENDER_DELAY_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [format, source, preamble]);
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);
  return (
    <div className="flex h-full flex-col gap-2 overflow-auto p-4 max-md:p-2">
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {url ? (
        <img
          src={url}
          alt="Rendered template"
          className="max-w-full self-center bg-paper max-md:min-h-0 max-md:object-contain"
        />
      ) : (
        !error && <p className="text-muted">Nothing to render yet.</p>
      )}
    </div>
  );
}

function TemplateEditor({
  template,
  others,
  allNames,
}: {
  template: Template;
  others: string[];
  allNames: string[];
}) {
  const client = useQueryClient();
  const [, navigate] = useLocation();
  const [confirmCreate, setConfirmCreate] = useState(false);
  const readOnly = template.builtin;
  const [name, setName] = useState(template.name);
  const [title, setTitle] = useState(template.title);
  const [source, setSource] = useState(template.source);
  const [nameError, setNameError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saved, setSaved] = useState(template);
  const mobile = useIsMobile();
  // On a phone the details are one row until asked for, or until they hold an error.
  const [detailsOpen, setDetailsOpen] = useState(false);

  const dirty =
    !readOnly && (name !== saved.name || title !== saved.title || source !== saved.source);
  useUnsavedGuard(dirty);

  const defaultTheme = useQuery({ queryKey: ["themes"], queryFn: api.listThemes }).data?.find(
    (t) => t.isDefault && t.format === template.format,
  );

  const refresh = () => client.invalidateQueries({ queryKey: ["templates"] });

  const save = useMutation({
    mutationFn: () =>
      api.updateTemplate(template.id, { name: name.trim(), title: title.trim(), source }),
    onSuccess: (t) => {
      setSaved(t);
      setName(t.name);
      setTitle(t.title);
      setNameError(null);
      setProblem(null);
      void refresh();
    },
    onError: (e) => {
      if (isDuplicate(e)) {
        setNameError(DUPLICATE_NAME_MESSAGE);
        setDetailsOpen(true);
      } else setProblem(e instanceof Error ? e.message : "Could not save the template.");
    },
  });

  const onSave = () => {
    setProblem(null);
    if (!name.trim() || !title.trim()) {
      setProblem("Name and title cannot be empty.");
      setDetailsOpen(true);
      return;
    }
    if (others.some((n) => n.trim().toLowerCase() === name.trim().toLowerCase())) {
      setNameError(DUPLICATE_NAME_MESSAGE);
      setDetailsOpen(true);
      return;
    }
    save.mutate();
  };

  const remove = useMutation({
    mutationFn: () => api.deleteTemplate(template.id),
    onSuccess: () => {
      void refresh();
      navigate("/");
    },
    onError: () => setProblem("Could not delete the template."),
  });

  // Saved at once, like a theme's: it is not part of the template's text.
  const setDefault = useMutation({
    mutationFn: (isDefault: boolean) => api.updateTemplate(template.id, { isDefault }),
    onSuccess: () => {
      setProblem(null);
      return refresh();
    },
    onError: () => setProblem("Could not change the default."),
  });

  const duplicate = useMutation({
    mutationFn: () =>
      createWithFreeName(`${template.name} copy`, allNames, {
        title: template.title,
        source: template.source,
        format: template.format,
      }),
    onSuccess: (t) => {
      void refresh();
      navigate(`/templates/${encodeURIComponent(t.id)}`);
    },
    onError: () => setProblem("Could not duplicate the template."),
  });

  /** A diagram from what is on screen; the template itself is not saved. */
  const createDiagram = () => {
    api
      .createDiagram(title.trim() || saved.title, null, template.format, source)
      .then((d) => {
        rememberFormat(template.format);
        void client.invalidateQueries({ queryKey: ["diagrams"] });
        navigate(`/d/${encodeURIComponent(d.id)}`);
      })
      .catch(() => setProblem("Could not create the diagram."));
  };
  const createFromTemplate = () => (dirty ? setConfirmCreate(true) : createDiagram());

  const state = readOnly ? null : save.isPending ? "Saving…" : dirty ? "Unsaved changes" : "Saved";

  const defaultLabel = `Default for new ${LANGUAGES[template.format].label} diagrams`;

  const fields = (
    <>
      <div className="w-60 max-md:w-full max-md:shrink-0">
        <Field label="Name">
          {(fid) => (
            <>
              <input
                id={fid}
                className={inputClass}
                value={name}
                readOnly={readOnly}
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? `${fid}-err` : undefined}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameError(null);
                }}
              />
              {nameError && (
                <p id={`${fid}-err`} role="alert" className="text-xs text-danger">
                  {nameError}
                </p>
              )}
            </>
          )}
        </Field>
      </div>
      <div className="w-36 max-md:w-full max-md:shrink-0">
        <Field label="Format">
          {(fid) => (
            // Fixed once created: its source is written in this format.
            <Select id={fid} value={template.format} onValueChange={() => {}} disabled>
              {Object.entries(LANGUAGES).map(([value, { label }]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <div className="w-64 max-md:w-full max-md:shrink-0">
        <Field label="Title of new diagrams">
          {(fid) => (
            <input
              id={fid}
              className={inputClass}
              value={title}
              readOnly={readOnly}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
        </Field>
      </div>
      {!readOnly && (
        <div className="flex h-[34px] items-center gap-2.5 self-end text-[13.5px] text-ink max-md:h-11 max-md:shrink-0 max-md:self-start">
          <Toggle
            label={defaultLabel}
            checked={template.isDefault}
            disabled={setDefault.isPending}
            onCheckedChange={(v) => setDefault.mutate(v)}
          />
          {defaultLabel}
        </div>
      )}
      {readOnly && (
        <p className="self-end pb-2 text-[12.5px] text-muted">
          Built-in templates are read-only. Use Duplicate to make your own copy.
        </p>
      )}
    </>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 max-md:gap-2.5">
      {mobile ? (
        <MobileHeader
          title={template.name}
          status={
            state ? (
              <output
                aria-live="polite"
                data-status={dirty ? "unsaved" : "saved"}
                className={`block text-xs font-medium ${dirty ? "text-muted" : "text-success"}`}
              >
                {state}
              </output>
            ) : (
              <p className="text-xs text-muted">Built-in template</p>
            )
          }
          action={
            readOnly ? (
              <Button
                className="h-11 shrink-0"
                disabled={duplicate.isPending}
                onClick={() => duplicate.mutate()}
              >
                Duplicate
              </Button>
            ) : (
              <Button
                variant="primary"
                className="h-11 min-w-[68px] shrink-0"
                disabled={!dirty || save.isPending}
                onClick={onSave}
              >
                Save
              </Button>
            )
          }
          menu={
            <>
              <MenuItem icon={<Icon name="plus" size={14} />} onSelect={createFromTemplate}>
                New diagram from this
              </MenuItem>
              {!readOnly && (
                <MenuItem danger onSelect={() => setConfirmDelete(true)}>
                  Delete
                </MenuItem>
              )}
            </>
          }
        />
      ) : (
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold">{template.name}</h2>
          <Badge tone="accent">{readOnly ? "Built-in" : "Template"}</Badge>
          {state && (
            <output
              aria-live="polite"
              data-status={dirty ? "unsaved" : "saved"}
              className={`flex items-center gap-1 text-[12.5px] font-medium ${dirty ? "text-muted" : "text-success"}`}
            >
              {!dirty && !save.isPending && <Icon name="check" size={13} />}
              {state}
            </output>
          )}
          <div className="ml-auto flex items-center gap-2">
            {readOnly ? (
              <Button disabled={duplicate.isPending} onClick={() => duplicate.mutate()}>
                Duplicate
              </Button>
            ) : (
              <>
                <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                  Delete
                </Button>
                <Button disabled={!dirty || save.isPending} onClick={onSave}>
                  Save
                </Button>
              </>
            )}
            <Button variant="primary" onClick={createFromTemplate}>
              <Icon name="plus" size={14} />
              New diagram from this
            </Button>
          </div>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      {mobile ? (
        <Collapsible
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
          className="order-2 shrink-0 rounded-card border border-line bg-card px-4 shadow-card"
        >
          <CollapsibleTrigger className="flex h-11 w-full items-center justify-between text-[12.5px] font-semibold text-muted">
            Details
            <Icon name={detailsOpen ? "chevd" : "chev"} size={14} />
          </CollapsibleTrigger>
          <CollapsibleContent className="flex max-h-[30dvh] flex-col gap-3 overflow-y-auto px-0.5 pb-3.5">
            {fields}
          </CollapsibleContent>
        </Collapsible>
      ) : (
        <div className="flex flex-wrap items-start gap-5 rounded-card border border-line bg-card px-4 py-3.5 shadow-card">
          {fields}
        </div>
      )}
      <div className="flex min-h-0 flex-1 gap-4 max-md:contents">
        <Card label="Source" className="min-w-0 flex-1 max-md:order-3 max-md:min-h-[220px]">
          <SourceEditor
            format={template.format}
            value={source}
            onChange={setSource}
            readOnly={readOnly}
          />
        </Card>
        <Card
          label="Preview"
          className="min-w-0 flex-1 max-md:order-1 max-md:h-[max(200px,30dvh)] max-md:flex-none"
          actions={
            defaultTheme ? (
              <span className="text-xs text-muted">
                with your default theme: {defaultTheme.name}
              </span>
            ) : undefined
          }
        >
          <Preview
            format={template.format}
            source={source}
            preamble={template.format === "mermaid" ? defaultTheme?.preamble : undefined}
          />
        </Card>
      </div>
      <ConfirmDialog
        open={confirmCreate}
        onOpenChange={setConfirmCreate}
        title="Create a diagram from unsaved edits?"
        description="The new diagram uses the text on screen. The template itself stays unsaved."
        confirmLabel="Create diagram"
        danger={false}
        onConfirm={() => {
          setConfirmCreate(false);
          createDiagram();
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${template.name}?`}
        description="Diagrams already made from this template are not changed."
        confirmLabel="Delete"
        onConfirm={() => {
          setConfirmDelete(false);
          remove.mutate();
        }}
      />
    </div>
  );
}
