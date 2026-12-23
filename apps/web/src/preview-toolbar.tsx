import { useState } from "react";
import { copyImage, downloadName, saveBlob, svgToPng } from "./preview-export";
import { useToast } from "./ui";

const btn =
  "rounded-row px-2 py-0.5 text-[12.5px] font-medium normal-case tracking-normal hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent";

/** Saving or copying the rendered diagram. `svg` is null when there is nothing to export. */
export function useExport(title: string, svg: Blob | null) {
  const [error, setError] = useState<string | null>(null);
  const notify = useToast();
  return {
    error,
    saveSvg: () => svg && saveBlob(svg, downloadName(title, "svg")),
    savePng: () => {
      if (!svg) return;
      setError(null);
      svgToPng(svg, 2)
        .then((png) => saveBlob(png, downloadName(title, "png")))
        .catch(() => setError("Could not export PNG"));
    },
    copyPng: () => {
      if (!svg) return;
      setError(null);
      copyImage(svgToPng(svg, 2))
        .then(() => notify("Image copied"))
        .catch(() => setError("Could not copy image"));
    },
  };
}

/**
 * Fit, Copy (with `copy`), SVG and PNG buttons for the Preview card's label bar. `svg` is null when
 * there is nothing to export; `empty` then says so.
 */
export function PreviewToolbar({
  title,
  svg,
  fit,
  onFit,
  copy = false,
  empty = false,
}: {
  title: string;
  svg: Blob | null;
  fit: boolean;
  onFit: () => void;
  copy?: boolean;
  empty?: boolean;
}) {
  const { error, saveSvg, savePng, copyPng } = useExport(title, svg);
  return (
    <div className="flex items-center gap-0.5">
      {error && (
        <span role="alert" className="mr-2 text-[12px] normal-case tracking-normal text-danger">
          {error}
        </span>
      )}
      {empty && (
        <span className="mr-2 text-[12px] normal-case tracking-normal text-muted">
          Nothing to export
        </span>
      )}
      <button
        type="button"
        aria-pressed={fit}
        disabled={!svg}
        onClick={onFit}
        className={`${btn} text-ink-2`}
      >
        Fit
      </button>
      {copy && (
        <button
          type="button"
          aria-label="Copy image"
          disabled={!svg}
          onClick={copyPng}
          className={`${btn} text-accent-fg`}
        >
          Copy
        </button>
      )}
      <button type="button" disabled={!svg} onClick={saveSvg} className={`${btn} text-accent-fg`}>
        SVG
      </button>
      <button type="button" disabled={!svg} onClick={savePng} className={`${btn} text-accent-fg`}>
        PNG
      </button>
    </div>
  );
}
