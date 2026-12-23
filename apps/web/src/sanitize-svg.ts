import DOMPurify from "dompurify";
import { declarations, scopeCss } from "./sanitize-css";

const purify = DOMPurify(window);

purify.addHook("uponSanitizeAttribute", (_node, data) => {
  const value = data.attrValue.trim();
  // Links and images may only carry their own data: nothing navigates or loads from elsewhere.
  if (data.attrName === "href" || data.attrName === "xlink:href") {
    if (!/^(#|data:image\/)/i.test(value)) data.keepAttr = false;
  }
  // `url()` may only point inside the drawing; CSS escapes could hide one, so none are allowed.
  else if (/url\(\s*(?!["']?#)|\\|@import/i.test(value) && !data.attrName.startsWith("data-")) {
    data.keepAttr = false;
  }
});

/**
 * A rendered SVG made safe to put in the page: the source is the user's (or an agent's), so scripts,
 * event handlers and outside references are dropped. Style sheets would restyle the app, so they are
 * dropped too, unless `keepStyle` (Mermaid draws with one): then they are confined to the drawing.
 */
export function sanitizeSvg(svg: string, { keepStyle = false } = {}): Node {
  const fragment = purify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: keepStyle ? ["foreignObject"] : ["style", "foreignObject"],
    RETURN_DOM_FRAGMENT: true,
  }) as unknown as DocumentFragment;
  if (keepStyle) confine(fragment);
  return fragment;
}

function confine(fragment: DocumentFragment): void {
  const id = fragment.querySelector("svg")?.getAttribute("id") ?? "";
  for (const style of fragment.querySelectorAll("style")) {
    const css = /^[\w-]+$/.test(id) ? scopeCss(style.textContent ?? "", id) : "";
    if (css) style.textContent = css;
    else style.remove();
  }
  for (const el of fragment.querySelectorAll("[style]")) {
    el.setAttribute("style", declarations(el.getAttribute("style") ?? ""));
  }
}
