import { type Ref, useImperativeHandle, useRef } from "react";

/** A textarea standing in for CodeMirror in jsdom tests. */
export const mock = {
  SourceEditor: ({
    value,
    onChange,
    readOnly,
    ref,
  }: {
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
        aria-label="PlantUML source"
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  },
};
