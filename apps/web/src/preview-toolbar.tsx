import { useState } from "react";
import { downloadName, saveBlob, svgToPng } from "./preview-export";

const btn =
  "rounded-row px-2 py-0.5 text-[12.5px] font-medium normal-case tracking-normal hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent";

/** Fit, SVG and PNG buttons for the Preview card's label bar. `svg` is null when nothing current is rendered. */
export function PreviewToolbar({
  title,
  svg,
  fit,
  onFit,
}: {
  title: string;
  svg: Blob | null;
  fit: boolean;
  onFit: () => void;
}) {
  const [error, setError] = useState(false);
  return (
    <div className="flex items-center gap-0.5">
      {error && (
        <span role="alert" className="mr-2 text-[12px] normal-case tracking-normal text-danger">
          Could not export PNG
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
      <button
        type="button"
        disabled={!svg}
        onClick={() => svg && saveBlob(svg, downloadName(title, "svg"))}
        className={`${btn} text-accent-fg`}
      >
        SVG
      </button>
      <button
        type="button"
        disabled={!svg}
        onClick={() => {
          if (!svg) return;
          setError(false);
          svgToPng(svg, 2)
            .then((png) => saveBlob(png, downloadName(title, "png")))
            .catch(() => setError(true));
        }}
        className={`${btn} text-accent-fg`}
      >
        PNG
      </button>
    </div>
  );
}
