import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, type ReactNode, useState } from "react";
import { listTemplates, listThemes } from "./api";
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Icon, Menu, MenuItem } from "./ui";

function useRemembered(key: string): [boolean, (open: boolean) => void] {
  const storageKey = `diagrams:dock:${key}`;
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  return [
    open,
    (next) => {
      setOpen(next);
      try {
        localStorage.setItem(storageKey, next ? "1" : "0");
      } catch {
        // storage unavailable: the state just isn't remembered
      }
    },
  ];
}

const rowClass =
  "mx-2 my-px flex h-[30px] w-[calc(100%-1rem)] items-center gap-2 rounded-[7px] pl-[22px] pr-2.5 text-left text-[13.5px] text-ink-2 hover:bg-hover max-md:h-11 max-md:text-[15px]";

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <div className="px-[18px] pb-0.5 pt-1.5 pl-[62px] text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
        {label}
      </div>
      {children}
    </>
  );
}

function Item({
  label,
  icon,
  marker,
  tag,
  onClick,
}: {
  label: string;
  icon: "drop" | "tpl";
  marker?: string;
  /** What sets it apart from another of the same name. */
  tag?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={rowClass} onClick={onClick}>
      <span className="w-4 shrink-0" />
      <Icon name={icon} className="shrink-0 text-muted" />
      <span className="truncate">{label}</span>
      {tag ? <span className="shrink-0 text-[11px] font-medium text-muted">{tag}</span> : null}
      {marker ? (
        <span className="ml-auto rounded bg-accent-soft px-1.5 text-[11px] font-medium text-accent-fg">
          {marker}
        </span>
      ) : null}
    </button>
  );
}

function NewLink({ label, ...rest }: { label: string } & ComponentProps<"button">) {
  return (
    <button type="button" className={`${rowClass} text-accent-fg`} {...rest}>
      <span className="w-4 shrink-0" />
      <Icon name="plus" className="shrink-0" />
      {label}
    </button>
  );
}

function Dock({
  id,
  title,
  icon,
  count,
  children,
  separated,
}: {
  id: string;
  title: string;
  icon: "drop" | "tpl";
  count: number | null;
  children: ReactNode;
  separated?: boolean;
}) {
  const [open, setOpen] = useRemembered(id);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={separated ? "border-t border-line" : ""}
    >
      <CollapsibleTrigger className="flex h-9 w-full items-center gap-2 pl-4 pr-[18px] text-[13px] font-semibold text-ink-2 hover:bg-hover max-md:h-12 max-md:text-sm">
        <Icon name={open ? "chevd" : "chev"} className="text-muted" />
        <Icon name={icon} className="text-muted" />
        {title}
        {count !== null ? (
          <span className="ml-auto text-xs font-normal text-muted">{count}</span>
        ) : null}
      </CollapsibleTrigger>
      <CollapsibleContent className="max-h-[40vh] overflow-y-auto pb-2">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Themes and Templates, pinned to the bottom of the sidebar; they grow upward. */
export function Docks({ onNavigate }: { onNavigate: (path: string) => void }) {
  const themes = useQuery({ queryKey: ["themes"], queryFn: listThemes });
  const builtinThemes = themes.data?.filter((t) => t.builtin) ?? [];
  const ownThemes = themes.data?.filter((t) => !t.builtin) ?? [];
  const templates = useQuery({ queryKey: ["templates"], queryFn: listTemplates });
  const builtinTemplates = templates.data?.filter((t) => t.builtin) ?? [];
  const ownTemplates = templates.data?.filter((t) => !t.builtin) ?? [];
  const openTemplate = (id: string) => onNavigate(`/templates/${encodeURIComponent(id)}`);
  return (
    <div className="shrink-0 border-t border-line bg-sidebar pt-1">
      <Dock id="themes" title="Themes" icon="drop" count={themes.data?.length ?? null}>
        {themes.isPending ? (
          <p className="py-2 pl-[62px] text-[13px] text-muted">Loading…</p>
        ) : themes.isError ? (
          <p role="alert" className="py-2 pl-[62px] pr-4 text-[13px] text-danger">
            Could not load themes
          </p>
        ) : (
          <>
            <Group label="Built-in">
              {builtinThemes.map((t) => (
                <Item
                  key={t.id}
                  icon="drop"
                  label={t.name}
                  marker={t.isDefault ? "default" : undefined}
                  tag={t.format === "mermaid" ? "Mermaid" : undefined}
                  onClick={() => onNavigate(`/themes/${encodeURIComponent(t.id)}`)}
                />
              ))}
            </Group>
            <Group label="Yours">
              {ownThemes.map((t) => (
                <Item
                  key={t.id}
                  icon="drop"
                  label={t.name}
                  marker={t.isDefault ? "default" : undefined}
                  tag={t.format === "mermaid" ? "Mermaid" : undefined}
                  onClick={() => onNavigate(`/themes/${encodeURIComponent(t.id)}`)}
                />
              ))}
              <Menu align="start" trigger={<NewLink label="New theme" />}>
                <MenuItem onSelect={() => onNavigate("/themes/new")}>PlantUML theme</MenuItem>
                <MenuItem onSelect={() => onNavigate("/themes/new?format=mermaid")}>
                  Mermaid theme
                </MenuItem>
              </Menu>
            </Group>
          </>
        )}
      </Dock>
      <Dock
        id="templates"
        title="Templates"
        icon="tpl"
        count={templates.data?.length ?? null}
        separated
      >
        {templates.isPending ? (
          <p className="py-2 pl-[62px] text-[13px] text-muted">Loading…</p>
        ) : templates.isError ? (
          <p role="alert" className="py-2 pl-[62px] pr-4 text-[13px] text-danger">
            Could not load templates
          </p>
        ) : (
          <>
            <Group label="Built-in">
              {builtinTemplates.map((t) => (
                <Item
                  key={t.id}
                  icon="tpl"
                  label={t.name}
                  tag={t.format === "mermaid" ? "Mermaid" : undefined}
                  onClick={() => openTemplate(t.id)}
                />
              ))}
            </Group>
            <Group label="Yours">
              {ownTemplates.map((t) => (
                <Item
                  key={t.id}
                  icon="tpl"
                  label={t.name}
                  marker={t.isDefault ? "default" : undefined}
                  tag={t.format === "mermaid" ? "Mermaid" : undefined}
                  onClick={() => openTemplate(t.id)}
                />
              ))}
              <Menu align="start" trigger={<NewLink label="New template" />}>
                <MenuItem onSelect={() => onNavigate("/templates/new")}>PlantUML template</MenuItem>
                <MenuItem onSelect={() => onNavigate("/templates/new?format=mermaid")}>
                  Mermaid template
                </MenuItem>
              </Menu>
            </Group>
          </>
        )}
      </Dock>
    </div>
  );
}
