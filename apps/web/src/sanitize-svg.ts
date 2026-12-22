import DOMPurify from "dompurify";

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
 * PlantUML's SVG made safe to put in the page: the source is the user's (or an agent's), so scripts,
 * event handlers, outside references and style sheets (which would restyle the app) are dropped.
 */
export function sanitizeSvg(svg: string): Node {
  const fragment = purify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["style", "foreignObject"],
    RETURN_DOM_FRAGMENT: true,
  });
  return fragment as unknown as Node;
}
