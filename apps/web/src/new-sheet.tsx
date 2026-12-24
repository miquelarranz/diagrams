import type { DiagramFormat, Template } from "@diagrams/shared";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { listTemplates } from "./api";
import { FORMATS, useFormatChoice } from "./format";
import { LANGUAGES } from "./source-languages";
import { BottomSheet, Icon, Segmented, SHEET_SNAP_POINTS, SheetHeader } from "./ui";

const label = "px-5 pb-1.5 pt-3.5 text-[11.5px] font-semibold uppercase tracking-wider text-muted";
const rowClass =
  "flex min-h-13 w-full shrink-0 items-center gap-3.5 px-5 text-left hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";

function Row({
  icon,
  onClick,
  children,
}: {
  icon: "diagram" | "folder" | "tpl";
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={`${rowClass} text-base text-ink`} onClick={onClick}>
      <Icon name={icon} className="shrink-0 text-muted" />
      <span className="min-w-0 break-words">{children}</span>
    </button>
  );
}

type NewSheetProps = {
  onDiagram: (format: DiagramFormat) => void;
  onFolder: () => void;
  onTemplate: (t: Template) => void;
  onManageTemplates: () => void;
};

/** The phone's New menu: one format switch for the blank diagram and the templates. */
export function NewSheet({
  open,
  onOpenChange,
  onClosed,
  ...actions
}: NewSheetProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The sheet has gone and handed focus back. */
  onClosed: () => void;
}) {
  return (
    <BottomSheet
      open={open}
      title="New"
      snapPoints={SHEET_SNAP_POINTS}
      onOpenChange={onOpenChange}
      onClosed={onClosed}
    >
      <SheetHeader title="New" onClose={() => onOpenChange(false)} />
      <SheetBody {...actions} />
    </BottomSheet>
  );
}

/** Mounted on every opening, so the switch starts on the last used format. */
function SheetBody({ onDiagram, onFolder, onTemplate, onManageTemplates }: NewSheetProps) {
  const [format, setFormat] = useFormatChoice();
  const templates = useQuery({ queryKey: ["templates"], queryFn: listTemplates });
  const ofFormat = templates.data?.filter((t) => t.format === format);
  const name = LANGUAGES[format].label;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-3">
      <div aria-hidden="true" className={label}>
        Format
      </div>
      <div className="px-5 [&>div]:flex">
        <Segmented
          label="Format"
          value={format}
          onValueChange={(v) => setFormat(v as DiagramFormat)}
          options={FORMATS.map((f) => ({ value: f, label: LANGUAGES[f].label }))}
          itemClassName="min-h-11 flex-1 text-[14.5px]"
        />
      </div>
      <Row icon="diagram" onClick={() => onDiagram(format)}>
        Blank {name} diagram
      </Row>
      <Row icon="folder" onClick={onFolder}>
        New folder
      </Row>
      <div className={label}>From template</div>
      {ofFormat?.map((t) => (
        <Row key={t.id} icon="tpl" onClick={() => onTemplate(t)}>
          {t.name}
        </Row>
      ))}
      {ofFormat?.length === 0 && (
        <p className="px-5 py-2 text-sm text-muted">No {name} templates yet</p>
      )}
      <button
        type="button"
        className={`${rowClass} text-[15px] font-semibold text-accent-fg`}
        onClick={onManageTemplates}
      >
        Manage templates…
      </button>
    </div>
  );
}
