import type { DiagramFormat } from "@diagrams/shared";
import { type Ref, useImperativeHandle, useRef } from "react";

/** A textarea standing in for CodeMirror in jsdom tests. */
export const mock = {
  SourceEditor: ({
    format,
    value,
    onChange,
    readOnly,
    ref,
  }: {
    format: DiagramFormat;
    value: string;
    onChange: (v: string) => void;
    readOnly?: boolean;
    ref?: Ref<{ focus: () => void }>;
  }) => {
    const field = useRef<HTMLTextAreaElement>(null);
    useImperativeHandle(ref, () => ({ focus: () => field.current?.focus() }), []);
    return (
      <textarea
        ref={field}
        aria-label={format === "mermaid" ? "Mermaid source" : "PlantUML source"}
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  },
};
