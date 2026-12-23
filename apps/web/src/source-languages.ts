import {
  Decoration,
  type DecorationSet,
  type EditorView,
  MatchDecorator,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import type { DiagramFormat } from "@diagrams/shared";

/** What the source editor does differently for each diagram format. */
export type SourceLanguage = {
  label: string;
  highlight: ViewPlugin<{ decorations: DecorationSet }>;
  /** What a touch keyboard buries: each key types `open`, then `close` after the cursor. */
  symbols: { label: string; open: string; close: string }[];
};

/**
 * Light-weight colouring, not a parser: directives and comments dim, keywords teal, arrows indigo.
 * The expression names what it matched with a `dim`, `key` or `arrow` group.
 */
function highlighter(regexp: RegExp) {
  const marks = {
    dim: Decoration.mark({ class: "cm-code-dim" }),
    key: Decoration.mark({ class: "cm-code-key" }),
    arrow: Decoration.mark({ class: "cm-code-arrow" }),
  };
  const matcher = new MatchDecorator({
    regexp,
    decoration: (m) => (m.groups?.dim ? marks.dim : m.groups?.key ? marks.key : marks.arrow),
  });
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = matcher.createDeco(view);
      }
      update(u: ViewUpdate) {
        this.decorations = matcher.updateDeco(u, this.decorations);
      }
    },
    { decorations: (v) => v.decorations },
  );
}

const PLANTUML =
  /(?<dim>^@(?:startuml|enduml).*$|'.*$)|(?<key>^(?:skinparam|!theme|left to right direction|top to bottom direction).*$)|(?<arrow><?[-.]+(?:\[[^\]]*\])?[-.]*>+)/gm;

/** Comments, `%%{init}%%` directives and the front matter fences. */
const MERMAID_DIM = String.raw`^[ \t]*%%.*$|^---[ \t]*$`;

/** Only at the start of a line, and not when the word is a node id (`end --> x`, `state[...]`). */
const MERMAID_KEY = String.raw`^[ \t]*(?:(?:flowchart|graph|direction)(?:[ \t]+(?:LR|RL|TB|TD|BT))?|sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|gantt|pie|journey|mindmap|timeline|gitGraph|subgraph|end|participant|actor|autonumber|activate|deactivate|loop|alt|else|opt|par|and|critical|break|rect|box|note|state|class|classDef|style|linkStyle|click|title|section)(?![\w-])(?![ \t]*(?:[-=.<[(]))`;

const MERMAID_ARROW = [
  // Entity relationships: `||--o{`, `}|..|{`
  String.raw`(?:\|\||\|o|\}\||\}o)(?:--|\.\.)(?:\|\||o\||\|\{|o\{)`,
  // Messages: `->>`, `-->>`, and `-x` or `-)` before `Name:`. A flowchart's `-->` takes its `|label|`.
  String.raw`-{1,2}(?:>{1,2}(?:\|[^|\n]*\|)?|[x)](?=[ \t]*[\w"]+[ \t]*:))`,
  // Links and class relations, with a flowchart's `|label|`: `-.->`, `==>`, `o--o`, `<|--`
  String.raw`(?:(?:<\|?|\*|(?<!\w)[ox](?=[-=]))?(?:-\.+-|-{2,}|={2,})(?:\|>|>|[ox](?!\w)|\*)?)(?:\|[^|\n]*\|)?`,
  // Dotted class relations: `..>`, `<|..`
  String.raw`(?:<\|?|\*|(?<!\w)o)\.\.(?:\|>|>)?|\.\.(?:\|>|>)`,
].join("|");

const MERMAID = new RegExp(
  `(?<dim>${MERMAID_DIM})|(?<key>${MERMAID_KEY})|(?<arrow>${MERMAID_ARROW})`,
  "gm",
);

export const LANGUAGES: Record<DiagramFormat, SourceLanguage> = {
  plantuml: {
    label: "PlantUML",
    highlight: highlighter(PLANTUML),
    symbols: [
      { label: "[ ]", open: "[", close: "]" },
      { label: "-->", open: "-->", close: "" },
      { label: ":", open: ":", close: "" },
      { label: '"', open: '"', close: "" },
      { label: "#", open: "#", close: "" },
    ],
  },
  mermaid: {
    label: "Mermaid",
    highlight: highlighter(MERMAID),
    symbols: [
      { label: "[ ]", open: "[", close: "]" },
      { label: "-->", open: "-->", close: "" },
      { label: "{ }", open: "{", close: "}" },
      { label: "( )", open: "(", close: ")" },
      { label: "|", open: "|", close: "" },
      { label: ":", open: ":", close: "" },
    ],
  },
};
