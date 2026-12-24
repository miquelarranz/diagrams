import { yieldToSource } from "@diagrams/shared";
import type { MermaidConfig } from "mermaid";

/**
 * A Mermaid theme is the text of `%%{init: {...}}%%` directives (and `%%` comments). It is read
 * here, not glued in front of the source: front matter has to stay first in a source, and Mermaid
 * ignores a broken directive without a word.
 */

type Json = Record<string, unknown>;

const DIRECTIVE = /%%\{\s*(\w+)\s*(?::([\s\S]*?))?\}%%/g;

/** What a theme may not set: the renderer's safety settings, and anything that fetches. */
const DENIED = new Set([
  "secure",
  "securityLevel",
  "startOnLoad",
  "maxTextSize",
  "maxEdges",
  "suppressErrorRendering",
  "htmlLabels",
  "dompurifyConfig",
]);

const isObject = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function merge(base: Json, over: Json): Json {
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const under = out[key];
    // Style sheets add up: a later rule wins, an earlier one still styles what it alone names.
    if (key === "themeCSS" && typeof under === "string" && typeof value === "string") {
      out[key] = `${under}\n${value}`;
    } else out[key] = isObject(under) && isObject(value) ? merge(under, value) : value;
  }
  return out;
}

function clean(value: Json): Json {
  const out: Json = {};
  for (const [key, v] of Object.entries(value)) {
    if (DENIED.has(key) || key.startsWith("__")) continue;
    if (typeof v === "string" && /[<>]|url\(/i.test(v)) continue;
    out[key] = isObject(v) ? clean(v) : v;
  }
  return out;
}

/** The settings a theme's text holds. Throws an `Error` to show when it is not valid. */
export function parseMermaidTheme(preamble: string): MermaidConfig {
  let config: Json = {};
  const rest = preamble.replace(DIRECTIVE, (_, name: string, args = "") => {
    if (name !== "init" && name !== "initialize") {
      throw new Error(`Theme: only init directives are allowed, not “${name}”`);
    }
    let value: unknown;
    try {
      // Single quotes are accepted, as in a directive in a diagram's source.
      value = JSON.parse(String(args).trim().replace(/'/g, '"'));
    } catch (err) {
      throw new Error(`Theme: the init directive is not valid JSON (${(err as Error).message})`);
    }
    if (!isObject(value)) throw new Error("Theme: the init directive needs a { } object");
    config = merge(config, value);
    return "";
  });
  const stray = rest.split("\n").find((line) => line.trim() && !/^\s*%%(?!\{)/.test(line));
  if (stray !== undefined) {
    throw new Error(
      `Theme: expected an %%{init: {…}}%% directive or a %% comment, got “${stray.trim().slice(0, 60)}”`,
    );
  }
  return clean(config);
}

/**
 * The theme under what the source says of itself. A source that names a Mermaid theme keeps none
 * of this theme's colours.
 */
export function composeMermaidConfig(theme: MermaidConfig, own: MermaidConfig): MermaidConfig {
  const base: Json = { ...(theme as Json) };
  if (own.theme) {
    delete base.theme;
    delete base.themeVariables;
    delete base.themeCSS;
  }
  return merge(yieldToSource(base, own as Json), own as Json);
}
