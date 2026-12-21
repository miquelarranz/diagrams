import { STARTER_TEMPLATES, type StarterTemplate } from "@diagrams/shared";
import { Button, Icon, IconButton, Menu, MenuItem, MenuLabel, MenuSeparator } from "./ui";

export type Creating = "diagram" | "folder";

/** Run after the menu has finished closing, so its focus handling cannot steal focus back. */
const afterMenu = (fn: () => void) => setTimeout(fn, 0);

/** The built-in starter templates as menu items (until user templates have their own list). */
export function TemplateItems({ onPick }: { onPick: (t: StarterTemplate) => void }) {
  return (
    <>
      {STARTER_TEMPLATES.map((t) => (
        <MenuItem key={t.id} icon={<Icon name="tpl" />} onSelect={() => onPick(t)}>
          {t.name}
        </MenuItem>
      ))}
    </>
  );
}

/** The sidebar's New button (diagram, folder, from template) and the search button next to it. */
export function NewMenu({
  onCreate,
  onTemplate,
  onManageTemplates,
  onSearch,
}: {
  onCreate: (what: Creating) => void;
  onTemplate: (t: StarterTemplate) => void;
  onManageTemplates: () => void;
  onSearch: () => void;
}) {
  return (
    <div className="flex gap-2 px-3 pb-2.5 pt-0.5">
      <Menu
        align="start"
        // Every action moves focus on (inline name field, new page): do not hand it back.
        onCloseAutoFocus={(e) => e.preventDefault()}
        trigger={
          <Button className="h-[34px] flex-1 justify-start gap-2 px-3 text-[13.5px] font-semibold">
            <Icon name="plus" />
            New
            <Icon name="chevd" size={14} className="ml-auto text-muted" />
          </Button>
        }
      >
        <MenuItem
          icon={<Icon name="diagram" />}
          onSelect={() => afterMenu(() => onCreate("diagram"))}
        >
          New diagram
        </MenuItem>
        <MenuItem
          icon={<Icon name="folder" />}
          onSelect={() => afterMenu(() => onCreate("folder"))}
        >
          New folder
        </MenuItem>
        <MenuSeparator />
        <MenuLabel>From template</MenuLabel>
        <TemplateItems onPick={onTemplate} />
        <MenuSeparator />
        <MenuItem onSelect={onManageTemplates}>Manage templates…</MenuItem>
      </Menu>
      <IconButton
        label="Search"
        className="size-[34px] border border-line bg-card"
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
}: {
  onNewDiagram: () => void;
  onTemplate: (t: StarterTemplate) => void;
}) {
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
        <Button variant="primary" onClick={onNewDiagram}>
          <Icon name="plus" />
          New diagram
        </Button>
        <Menu
          align="start"
          trigger={
            <Button>
              <Icon name="tpl" />
              From template
            </Button>
          }
        >
          <TemplateItems onPick={onTemplate} />
        </Menu>
      </div>
    </div>
  );
}

/** The Templates section: the built-in starters until user templates are listed here. */
export function TemplatesSection() {
  return (
    <section aria-label="Templates" className="py-4">
      <h2 className="pb-3 text-xl">Templates</h2>
      <ul className="flex max-w-md flex-col gap-1.5">
        {STARTER_TEMPLATES.map((t) => (
          <li key={t.id} className="flex items-center gap-2 text-sm text-ink">
            <Icon name="tpl" className="text-muted" />
            {t.name}
          </li>
        ))}
      </ul>
    </section>
  );
}
