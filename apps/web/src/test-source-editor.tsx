/** A textarea standing in for CodeMirror in jsdom tests. */
export const mock = {
  SourceEditor: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea
      aria-label="PlantUML source"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
};
