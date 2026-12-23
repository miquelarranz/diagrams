import { DEFAULT_DIAGRAM_FORMAT, type DiagramFormat, diagramFormatSchema } from "@diagrams/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { listDiagrams } from "./api";
import { LANGUAGES } from "./source-languages";

export const FORMATS = diagramFormatSchema.options;

const KEY = "diagrams:format";

/** The format of the last diagram made in this browser, or null when none was chosen yet. */
export function lastFormat(): DiagramFormat | null {
  try {
    const saved = diagramFormatSchema.safeParse(localStorage.getItem(KEY));
    return saved.success ? saved.data : null;
  } catch {
    return null;
  }
}

export function rememberFormat(format: DiagramFormat) {
  try {
    localStorage.setItem(KEY, format);
  } catch {
    // storage unavailable: the choice just isn't remembered
  }
}

/** A format switch that starts on the last used one. Switching alone remembers nothing. */
export function useFormatChoice() {
  return useState<DiagramFormat>(() => lastFormat() ?? DEFAULT_DIAGRAM_FORMAT);
}

/** Format tags only say something once the user has a diagram that is not PlantUML. */
export function useShowFormats(): boolean {
  const diagrams = useQuery({ queryKey: ["diagrams"], queryFn: listDiagrams });
  return diagrams.data?.some((d) => d.format !== DEFAULT_DIAGRAM_FORMAT) ?? false;
}

/** The small format tag shown wherever a diagram is listed. */
export function FormatTag({ format }: { format: DiagramFormat }) {
  return (
    <span className="shrink-0 rounded-[5px] bg-canvas px-1.5 py-px text-[10.5px] font-semibold normal-case tracking-normal text-muted">
      {LANGUAGES[format].label}
    </span>
  );
}
