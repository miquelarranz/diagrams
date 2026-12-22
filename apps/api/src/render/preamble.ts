/** The line that opens a diagram; the preamble goes right after it. */
export const START_LINE = /^\s*@start\w+/i;

/**
 * Where the preamble lines of a styled diagram go: after the first `@start...` line, or at the top
 * of a source that has none (PlantUML adds `@startuml` itself). Rendering and zip export share it,
 * so an exported file looks as it does in the app.
 */
export const preambleIndex = (lines: readonly string[]): number =>
  lines.findIndex((l) => START_LINE.test(l)) + 1;

export function insertPreamble(source: string, preamble: readonly string[]): string {
  const lines = source.split("\n");
  lines.splice(preambleIndex(lines), 0, ...preamble);
  return lines.join("\n");
}
