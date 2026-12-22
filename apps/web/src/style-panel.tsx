import { PLANTUML_STYLE_SETTINGS, type Style, type StyleSetting } from "@diagrams/shared";
import { useState } from "react";
import {
  ColorRow,
  FontControl,
  SliderControl,
  StepperControl,
  StyleRow,
  SwitchControl,
} from "./style-controls";
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Icon } from "./ui";

type Key = keyof Style;
const SETTINGS = PLANTUML_STYLE_SETTINGS as readonly StyleSetting<Key>[];

/** The groups of shared settings, in the order shown. */
const GROUPS: { title: string; keys: Key[] }[] = [
  { title: "Colors", keys: ["background", "textColor", "accent", "lineColor"] },
  { title: "Typography", keys: ["font", "fontSize"] },
  { title: "Shape", keys: ["cornerRadius", "lineThickness", "shadows"] },
];
const TYPES = [
  { group: "component", title: "Component diagrams" },
  { group: "sequence", title: "Sequence diagrams" },
  { group: "flow", title: "Flow diagrams" },
] as const;

interface Props {
  style: Style;
  onChange: (style: Style) => void;
  disabled?: boolean;
}

/** The row for any setting, with the control its type calls for. */
export function SettingRow({
  setting,
  style,
  onChange,
  disabled,
}: Props & { setting: StyleSetting<Key> }) {
  const { key } = setting;
  const value = style[key];
  const set = (next: unknown) => onChange({ ...style, [key]: next } as Style);
  const reset = () => {
    const { [key]: _, ...rest } = style;
    onChange(rest);
  };
  if (setting.type === "color") {
    return (
      <ColorRow
        setting={setting}
        value={value as string | undefined}
        onChange={set}
        onReset={reset}
        disabled={disabled}
      />
    );
  }
  const shared = { onChange: set, disabled };
  return (
    <StyleRow label={setting.label} onReset={value === undefined || disabled ? undefined : reset}>
      {setting.type === "font" ? (
        <FontControl {...shared} setting={setting} value={value as string | undefined} />
      ) : setting.type === "switch" ? (
        <SwitchControl {...shared} setting={setting} value={value as boolean | undefined} />
      ) : key === "fontSize" ? (
        <StepperControl {...shared} setting={setting} value={value as number | undefined} />
      ) : (
        <SliderControl
          {...shared}
          setting={setting}
          value={value as number | undefined}
          unit={key === "cornerRadius" ? "px" : undefined}
        />
      )}
    </StyleRow>
  );
}

function TypeFoldOut({ title, group, ...props }: Props & (typeof TYPES)[number]) {
  const [open, setOpen] = useState(false);
  const settings = SETTINGS.filter((s) => s.group === group);
  const count = settings.filter((s) => props.style[s.key] !== undefined).length;
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex h-9 w-full items-center gap-2 px-4 text-[13px] font-semibold text-ink-2 focus-visible:outline-2 focus-visible:outline-accent">
        <Icon name={open ? "chevd" : "chev"} size={14} className="text-muted" />
        {title}{" "}
        {count > 0 ? (
          <span className="ml-2 rounded-pill bg-accent-soft px-2 text-[11.5px] text-accent-fg">
            {count} set
          </span>
        ) : (
          <span className="ml-2 text-[11.5px] font-normal text-muted">uses the shared values</span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent className="pb-1.5 pl-5">
        {settings.map((s) => (
          <SettingRow key={s.key} setting={s} {...props} />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Pickers for every style setting: the shared groups, then a fold-out per diagram type. */
export function StylePanel(props: Props) {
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
              setting={SETTINGS.find((s) => s.key === key) as StyleSetting<Key>}
              {...props}
            />
          ))}
        </section>
      ))}
      <div className="pt-2">
        {TYPES.map((type) => (
          <TypeFoldOut key={type.group} {...type} {...props} />
        ))}
      </div>
    </div>
  );
}
