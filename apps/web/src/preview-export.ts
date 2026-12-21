/** File name for a download: the diagram's title with characters filesystems refuse replaced. */
export function downloadName(title: string, ext: "svg" | "png"): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what we strip
  const clean = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").trim();
  return `${clean || "diagram"}.${ext}`;
}

/** The SVG's size in CSS pixels: its width/height attributes, else its viewBox. */
export function svgSize(text: string): { width: number; height: number } {
  const root = /<svg\b[^>]*>/i.exec(text)?.[0] ?? "";
  const num = (name: string) => {
    const m = new RegExp(`\\b${name}="([\\d.]+)(?:px)?"`, "i").exec(root);
    return m?.[1] ? Number.parseFloat(m[1]) : 0;
  };
  let width = num("width");
  let height = num("height");
  if (!width || !height) {
    const vb = /viewBox="[\s,]*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(root);
    width = vb?.[1] ? Number.parseFloat(vb[1]) : 300;
    height = vb?.[2] ? Number.parseFloat(vb[2]) : 150;
  }
  return { width, height };
}

/** Rasterises an SVG at `scale` times its size onto a white background. */
export async function svgToPng(svg: Blob, scale = 2): Promise<Blob> {
  const { width, height } = svgSize(await svg.text());
  const url = URL.createObjectURL(svg);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("could not encode PNG"))),
        "image/png",
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Saves a blob under `name` through a temporary link. */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
