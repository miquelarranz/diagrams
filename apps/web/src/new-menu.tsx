import type { DiagramFormat, Template } from "@diagrams/shared";
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { Link } from "wouter";
import { listTemplates } from "./api";
import { FORMATS, lastFormat, useFormatChoice } from "./format";
import { LANGUAGES } from "./source-languages";
import {
  Badge,
  Button,
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuLabel,
  MenuSegmented,
  MenuSeparator,
} from "./ui";

export type Creating = { what: "folder" } | { what: "diagram"; format: DiagramFormat };

/** Run after the menu has finished closing, so its focus handling cannot steal focus back. */
const afterMenu = (fn: () => void) => setTimeout(fn, 0);

/** One row per format, to start a blank diagram in it. */
function FormatItems({ onPick }: { onPick: (format: DiagramFormat) => void }) {
  const last = lastFormat();
  return (
    <>
      {FORMATS.map((f) => (
        <MenuItem key={f} icon={<Icon name="diagram" />} onSelect={() => onPick(f)}>
          {LANGUAGES[f].label}
          {f === last && <span className="ml-auto pl-4 text-xs text-muted">Last used</span>}
        </MenuItem>
      ))}
    </>
  );
}

/** A format switch, then the built-in and own templates of that format. */
function TemplateItems({ onPick }: { onPick: (t: Template) => void }) {
  const [format, setFormat] = useFormatChoice();
  const templates = useQuery({ queryKey: ["templates"], queryFn: listTemplates });
  const ofFormat = templates.data?.filter((t) => t.format === format);
  return (
    <>
      <MenuSegmented
        label="Template format"
        value={format}
        onValueChange={(v) => setFormat(v as DiagramFormat)}
        options={FORMATS.map((f) => ({ value: f, label: LANGUAGES[f].label }))}
      />
      {ofFormat?.map((t) => (
        <MenuItem key={t.id} icon={<Icon name="tpl" />} onSelect={() => onPick(t)}>
          {t.name}
        </MenuItem>
      ))}
      {ofFormat?.length === 0 && (
        <p className="px-2.5 py-1.5 text-[13px] text-muted">
          No {LANGUAGES[format].label} templates yet
        </p>
      )}
    </>
  );
}

/** The sidebar's New button (diagram, folder, from template) and the search button next to it. */
export function NewMenu({
  onCreate,
  onTemplate,
  onManageTemplates,
  onSearch,
  onOpenSheet,
}: {
  onCreate: (what: Creating) => void;
  onTemplate: (t: Template) => void;
  onManageTemplates: () => void;
  onSearch: () => void;
  /** On a phone the New button opens a sheet (`NewSheet`) instead of the menu. */
  onOpenSheet?: () => void;
}) {
  const button = (
    <Button
      className="h-[34px] flex-1 justify-start gap-2 px-3 text-[13.5px] font-semibold max-md:h-11 max-md:text-[15px]"
      {...(onOpenSheet && { "aria-haspopup": "dialog" as const, onClick: onOpenSheet })}
    >
      <Icon name="plus" />
      New
      <Icon name="chevd" size={14} className="ml-auto text-muted" />
    </Button>
  );
  return (
    <div className="flex gap-2 px-3 pb-2.5 pt-0.5">
      {onOpenSheet ? (
        button
      ) : (
        <Menu
          align="start"
          // Every action moves focus on (inline name field, new page): do not hand it back.
          onCloseAutoFocus={(e) => e.preventDefault()}
          trigger={button}
        >
          <MenuLabel>New diagram</MenuLabel>
          <FormatItems
            onPick={(format) => afterMenu(() => onCreate({ what: "diagram", format }))}
          />
          <MenuSeparator />
          <MenuItem
            icon={<Icon name="folder" />}
            onSelect={() => afterMenu(() => onCreate({ what: "folder" }))}
          >
            New folder
          </MenuItem>
          <MenuSeparator />
          <MenuLabel>From template</MenuLabel>
          <TemplateItems onPick={onTemplate} />
          <MenuSeparator />
          <MenuItem onSelect={onManageTemplates}>Manage templates…</MenuItem>
        </Menu>
      )}
      <IconButton
        label="Search"
        className="size-[34px] border border-line bg-card max-md:size-11"
        onClick={onSearch}
      >
        <Icon name="search" />
      </IconButton>
    </div>
  );
}

/** Shown in the main area whenever no diagram is open. */
export function EmptyState({
  onNewDiagram,
  onTemplate,
  onOpenSheet,
}: {
  onNewDiagram: (format: DiagramFormat) => void;
  onTemplate: (t: Template) => void;
  /** On a phone both buttons open the New sheet. */
  onOpenSheet?: () => void;
}) {
  const picked = useRef(false);
  const sheet = onOpenSheet && { "aria-haspopup": "dialog" as const, onClick: onOpenSheet };
  const newDiagram = (
    <Button variant="primary" className="max-md:min-h-11" {...sheet}>
      <Icon name="plus" />
      New diagram
    </Button>
  );
  const fromTemplate = (
    <Button className="max-md:min-h-11" {...sheet}>
      <Icon name="tpl" />
      From template
    </Button>
  );
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <span className="flex size-12 items-center justify-center rounded-card bg-accent-soft text-accent-fg">
        <Icon name="diagram" size={24} />
      </span>
      <h2 className="text-base font-semibold text-ink">No diagram open</h2>
      <p className="max-w-sm text-sm text-muted">
        Pick one from the library, or start a new one. Drag diagrams onto folders to organise them.
      </p>
      <div className="flex gap-2">
        {sheet ? (
          <>
            {newDiagram}
            {fromTemplate}
          </>
        ) : (
          <>
            <Menu
              align="start"
              // After a pick the name field takes focus; after Escape it returns to the button.
              onCloseAutoFocus={(e) => {
                if (picked.current) e.preventDefault();
                picked.current = false;
              }}
              trigger={newDiagram}
            >
              <FormatItems
                onPick={(format) => {
                  picked.current = true;
                  afterMenu(() => onNewDiagram(format));
                }}
              />
            </Menu>
            <Menu align="start" trigger={fromTemplate}>
              <TemplateItems onPick={onTemplate} />
            </Menu>
          </>
        )}
      </div>
    </div>
  );
}

/** The Templates section: built-in and own templates, each opening its page. */
export function TemplatesSection() {
  const templates = useQuery({ queryKey: ["templates"], queryFn: listTemplates });
  return (
    <section aria-label="Templates" className="py-4">
      <h2 className="pb-3 text-xl">Templates</h2>
      <ul className="flex max-w-md flex-col gap-1.5">
        {(templates.data ?? []).map((t) => (
          <li key={t.id} className="flex items-center gap-2 text-sm text-ink">
            <Icon name="tpl" className="shrink-0 text-muted" />
            <Link
              href={`/templates/${encodeURIComponent(t.id)}`}
              className="min-w-0 wrap-anywhere hover:underline max-md:flex max-md:min-h-11 max-md:items-center"
            >
              {t.name}
            </Link>
            {t.format === "mermaid" && <Badge>Mermaid</Badge>}
          </li>
        ))}
      </ul>
    </section>
  );
}
