import { useState } from "react";
import { renderImage } from "./api";

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const fileName = (title: string, ext: string) =>
  `${
    title
      .trim()
      .replace(/[^\w.-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "diagram"
  }.${ext}`;

/** Download as SVG or PNG, and copy the image (PNG) to the clipboard. */
export function ExportMenu({
  source,
  title,
  disabled,
}: {
  source: string;
  title: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const save = async (kind: "svg" | "png") => {
    setOpen(false);
    setMessage(null);
    try {
      download(await renderImage(source, kind), fileName(title, kind));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Export failed.");
    }
  };

  const copy = async () => {
    setOpen(false);
    setMessage(null);
    try {
      if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
        throw new Error("clipboard unavailable");
      }
      // Pass the promise so the write starts inside the click (user gesture).
      const png = renderImage(source, "png");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      setMessage("Image copied.");
    } catch {
      setMessage("Could not copy the image (clipboard access refused). Use Export to download it.");
    }
  };

  return (
    <div className="relative flex items-center gap-3">
      <button
        type="button"
        className="hover:text-accent disabled:opacity-50"
        disabled={disabled}
        onClick={() => void copy()}
      >
        Copy image
      </button>
      <button
        type="button"
        className="hover:text-accent disabled:opacity-50"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Export
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-10 mt-1 border border-rule bg-bg p-1"
        >
          <button
            type="button"
            role="menuitem"
            className="block w-full px-2 py-1 text-left hover:text-accent"
            onClick={() => void save("svg")}
          >
            Download SVG
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full px-2 py-1 text-left hover:text-accent"
            onClick={() => void save("png")}
          >
            Download PNG
          </button>
        </div>
      )}
      {message && (
        <span
          role="status"
          className="absolute right-0 top-full mt-1 whitespace-nowrap border border-rule bg-bg p-1 text-xs"
        >
          {message}
        </span>
      )}
    </div>
  );
}
