import {
  type DiagramFormat,
  MERMAID_STYLE_SETTINGS,
  PLANTUML_STYLE_SETTINGS,
  type Style,
  type StyleSetting,
  tint,
} from "@diagrams/shared";
import { useState } from "react";
import {
  ColorRow,
  FontControl,
  type Layer,
  SliderControl,
  StepperControl,
  StyleRow,
  SwitchControl,
} from "./style-controls";
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Icon } from "./ui";

type Key = keyof Style;
const SETTINGS: Record<DiagramFormat, readonly StyleSetting<Key>[]> = {
  plantuml: PLANTUML_STYLE_SETTINGS as readonly StyleSetting<Key>[],
  mermaid: MERMAID_STYLE_SETTINGS as readonly StyleSetting<Key>[],
};

/** The groups of shared settings, in the order shown. */
const GROUPS: { title: string; keys: Key[] }[] = [
  { title: "Colors", keys: ["background", "textColor", "accent", "lineColor"] },
  { title: "Typography", keys: ["font", "fontSize"] },
  { title: "Shape", keys: ["cornerRadius", "lineThickness", "shadows"] },
];
type TypeGroup = { group: StyleSetting["group"]; title: string };
const TYPES: Record<DiagramFormat, TypeGroup[]> = {
  plantuml: [
    { group: "component", title: "Component diagrams" },
    { group: "sequence", title: "Sequence diagrams" },
    { group: "flow", title: "Flow diagrams" },
  ],
  // Mermaid has no component diagrams: its flowcharts take their place.
  mermaid: [
    { group: "flow", title: "Flowcharts" },
    { group: "sequence", title: "Sequence diagrams" },
  ],
};

interface Props {
  style: Style;
  onChange: (style: Style) => void;
  disabled?: boolean;
  /**
   * The values underneath (a theme's), when `style` sits on top of them: unset rows show them greyed,
   * tagged "Theme", or "Default" where there is none.
   */
  base?: Style;
  /** Whose settings and groups are shown; PlantUML's unless said. */
  format?: DiagramFormat;
}

/** The row for any setting, with the control its type calls for. */
export function SettingRow({
  setting: own,
  style,
  onChange,
  disabled,
  base,
  accented,
}: Props & {
  setting: StyleSetting<Key>;
  /** What the accent gives this setting when nothing else sets it. */
  accented?: string;
}) {
  const { key } = own;
  // An unset control shows its setting's default, so the value underneath is passed as that.
  const inherited = base?.[key];
  const below = inherited ?? accented;
  const setting = below === undefined ? own : ({ ...own, default: below } as StyleSetting<Key>);
  const value = style[key];
  const set = (next: unknown) => onChange({ ...style, [key]: next } as Style);
  const reset = () => {
    const { [key]: _, ...rest } = style;
    onChange(rest);
  };
  const layer: Layer | undefined = base && {
    changed: value !== undefined,
    tag: inherited !== undefined ? "Theme" : accented !== undefined ? "Accent" : "Default",
  };
  const greyed = layer && !layer.changed ? "opacity-60 grayscale" : "";
  if (setting.type === "color") {
    return (
      <ColorRow
        setting={setting}
        value={value as string | undefined}
        onChange={set}
        onReset={reset}
        disabled={disabled}
        layer={layer}
      />
    );
  }
  const shared = { onChange: set, disabled };
  return (
    <StyleRow
      label={setting.label}
      onReset={value === undefined ? undefined : reset}
      layer={layer}
      disabled={disabled}
    >
      {setting.type === "font" ? (
        <FontControl
          {...shared}
          setting={setting}
          value={value as string | undefined}
          layered={!!layer}
        />
      ) : setting.type === "switch" ? (
        <span className={`flex ${greyed}`}>
          <SwitchControl {...shared} setting={setting} value={value as boolean | undefined} />
        </span>
      ) : key === "fontSize" ? (
        <StepperControl {...shared} setting={setting} value={value as number | undefined} />
      ) : (
        <span className={`flex ${greyed}`}>
          <SliderControl
            {...shared}
            setting={setting}
            value={value as number | undefined}
            unit={key === "cornerRadius" ? "px" : undefined}
          />
        </span>
      )}
    </StyleRow>
  );
}

/** In Mermaid the accent colours the nodes and participants: their rows show what it gives. */
function fromAccent(key: Key, { format, style }: Props): string | undefined {
  // A theme's accent says nothing sure about its fills: only one set here does.
  const { accent } = style;
  if (format !== "mermaid" || !accent) return undefined;
  if (key.endsWith("Fill")) return tint(accent);
  return key.endsWith("Border") ? accent : undefined;
}

function TypeFoldOut({ title, group, ...props }: Props & TypeGroup) {
  const [open, setOpen] = useState(false);
  const settings = SETTINGS[props.format ?? "plantuml"].filter((s) => s.group === group);
  const count = settings.filter((s) => props.style[s.key] !== undefined).length;
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex h-9 in-data-touch:h-11 w-full items-center gap-2 px-4 text-[13px] font-semibold text-ink-2 focus-visible:outline-2 focus-visible:outline-accent">
        <Icon name={open ? "chevd" : "chev"} size={14} className="text-muted" />
        {title}{" "}
        {count > 0 ? (
          <span className="ml-2 rounded-pill bg-accent-soft px-2 text-[11.5px] text-accent-fg">
            {count} set
          </span>
        ) : (
          !props.base && (
            <span className="ml-2 text-[11.5px] font-normal text-muted">
              uses the shared values
            </span>
          )
        )}
      </CollapsibleTrigger>
      <CollapsibleContent className={`pb-1.5 ${props.base ? "" : "pl-5"}`}>
        {settings.map((s) => (
          <SettingRow key={s.key} setting={s} accented={fromAccent(s.key, props)} {...props} />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Pickers for every style setting: the shared groups, then a fold-out per diagram type. */
export function StylePanel(props: Props) {
  const format = props.format ?? "plantuml";
  return (
    <div>
      {GROUPS.map(({ title, keys }) => (
        <section key={title} className="border-b border-line pt-2.5 pb-1.5">
          <h3 className="px-4 text-[11px] font-semibold uppercase tracking-wider text-muted">
            {title}
          </h3>
          {keys.map((key) => (
            <SettingRow
              key={key}
              setting={SETTINGS[format].find((s) => s.key === key) as StyleSetting<Key>}
              {...props}
            />
          ))}
        </section>
      ))}
      <div className="pt-2">
        {TYPES[format].map((type) => (
          <TypeFoldOut key={type.group} {...type} {...props} />
        ))}
      </div>
    </div>
  );
}
