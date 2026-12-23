/**
 * A drawing's style sheet, cut down to what cannot leave the drawing: rules for elements inside
 * `#id` and animations. Nothing is loaded (`@import`, `url()` except `url(#…)`, images), and it is
 * rebuilt from what was understood, so whatever is not understood is dropped.
 */
export function scopeCss(css: string, id: string): string {
  // An escape could hide anything from the checks below.
  if (css.includes("\\")) return "";
  const text = stripComments(css);
  return text === null ? "" : rules(text, (prelude, body) => scopedRule(prelude, body, id));
}

/** Animation names the app uses itself; a drawing must not redefine them. */
const APP_ANIMATIONS = /^(pulse|spin|ping|bounce)$/i;
const LOADS = /url\(\s*(?!["']?#)|@import|image-set\(|cross-fade\(|image\(|src\(|expression\(/i;

/** Without comments; null when a string is not closed on its line (browsers would read on). */
function stripComments(css: string): string | null {
  let out = "";
  let quote = "";
  for (let i = 0; i < css.length; i++) {
    const c = css.charAt(i);
    if (quote) {
      if (c === "\n" || c === "\r" || c === "\f") return null;
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 1;
      out += " ";
      continue;
    }
    out += c;
  }
  return quote ? null : out;
}

/** Splits at `separator` where it is not inside a string, brackets or a block. */
function split(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (c === separator && depth === 0) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(text.slice(from));
  return parts;
}

/** Rebuilds each `prelude { body }` through `rewrite`; statements like `@import …;` are dropped. */
function rules(css: string, rewrite: (prelude: string, body: string) => string): string {
  let out = "";
  let quote = "";
  let depth = 0;
  let from = 0;
  let open = -1;
  for (let i = 0; i < css.length; i++) {
    const c = css.charAt(i);
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "{") {
      if (depth++ === 0) open = i;
    } else if (c === "}") {
      if (depth === 0) return out; // unbalanced: trust nothing after it
      if (--depth === 0) {
        out += rewrite(css.slice(from, open).trim(), css.slice(open + 1, i));
        from = i + 1;
      }
    } else if (c === ";" && depth === 0) from = i + 1;
  }
  return out;
}

function scopedRule(prelude: string, body: string, id: string): string {
  const keyframes = /^@(?:-webkit-)?keyframes\s+([\w-]+)$/.exec(prelude);
  if (keyframes) {
    if (APP_ANIMATIONS.test(keyframes[1] as string)) return "";
    const frames = rules(body, (step, decls) =>
      /^(from|to|[\d.]+%)(\s*,\s*(from|to|[\d.]+%))*$/.test(step)
        ? `${step}{${declarations(decls)}}`
        : "",
    );
    return `${prelude}{${frames}}`;
  }
  // Nested rules could point anywhere.
  if (body.includes("{")) return "";
  const own = new RegExp(`^#${id}(?![\\w-])`);
  const selectors = split(prelude, ",").map((s) => s.trim());
  const inside = selectors.every(
    // A sibling combinator would step out of the drawing.
    (s) => own.test(s) && !/[~+]/.test(s.replace(/\([^()]*\)|\[[^\]]*\]/g, "")),
  );
  return inside ? `${selectors.join(",")}{${declarations(body)}}` : "";
}

/** The declarations that load nothing and cannot lift an element out of its place. */
export function declarations(body: string): string {
  return split(body, ";")
    .map((d) => d.trim())
    .filter((d) => d && !LOADS.test(d) && !/^position\s*:/i.test(d) && !/[{}<]/.test(d))
    .join(";");
}
