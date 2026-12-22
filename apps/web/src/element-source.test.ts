import { describe, expect, it } from "vitest";
import { type ElementColors, locateElement, readColors, writeColors } from "./element-source";

const uml = (...lines: string[]) => ["@startuml", ...lines, "@enduml"].join("\n");
const locate = (source: string, name: string, sourceLine?: number, rendered = source) =>
  locateElement(source, { name, sourceLine, rendered });
const paint = (source: string, name: string, line: number, colors: ElementColors) => {
  const at = locate(source, name, line);
  if (at.kind !== "component") throw new Error(at.kind);
  return writeColors(source, at, colors);
};
const BLUE = { fill: "DCE8FF" };

describe("locateElement", () => {
  it("finds a declared component by its name or alias", () => {
    for (const [line, name] of [
      ["[API]", "API"],
      ["component API", "API"],
      ['component "The API" as API <<svc>>', "API"],
      ["[The API] as API #red", "API"],
      ['component API as "The API"', "API"],
      ["component [The API] {", "The API"],
      ["component API [", "API"],
    ] as const) {
      expect(locate(uml(line), name, 1), line).toMatchObject({ kind: "component", line: 1 });
    }
  });

  it("finds a component nested in a package by its qualified name", () => {
    expect(locate(uml("package P {", "  [API]", "}"), "P.API", 2)).toMatchObject({
      kind: "component",
      line: 2,
    });
  });

  it("marks an interface", () => {
    expect(locate(uml('() "REST" as r'), "r", 1)).toMatchObject({ interface: true });
    expect(locate(uml("[r]"), "r", 1)).toMatchObject({ interface: false });
  });

  it("finds a component that only appears on a link", () => {
    expect(locate(uml("[Web app] --> [API] : checkout"), "API", 1)).toMatchObject({
      kind: "component",
      line: 1,
      declared: false,
    });
  });

  it("does not support other kinds of element", () => {
    expect(locate(uml("database Orders"), "Orders", 1).kind).toBe("unsupported");
    expect(locate(uml("rectangle R"), "R", 1).kind).toBe("unsupported");
    // A bare name on a link may be a class or a participant.
    expect(locate(uml("A --> B"), "A", 1).kind).toBe("unsupported");
  });

  it("copes with a missing @startuml and with blank lines PlantUML did not count", () => {
    expect(locate("[A]\n[B]", "B", 2)).toMatchObject({ line: 1 });
    expect(locate("@startuml\n\n\n[A]\n@enduml", "A", 1)).toMatchObject({ line: 3 });
  });

  it.each(["' my diagram", "/' header '/"])(
    "does not count a comment after blank lines as blank: %s",
    (comment) => {
      const source = uml("", comment, "[A]", "[B]");
      expect(locate(source, "A", 2)).toMatchObject({ line: 3 });
      expect(locate(source, "B", 3)).toMatchObject({ line: 4 });
    },
  );

  it("counts from the top when something precedes @startuml (the server adds its own)", () => {
    expect(locate("' c\n@startuml\n[A]\n@enduml", "A", 3)).toMatchObject({ line: 2 });
    const source = "' c\n@startuml\n[A] --> [B]\n[B] --> [C]\n@enduml";
    expect(locate(source, "B", 3)).toMatchObject({ line: 2 });
    const made = uml("!procedure f($n)", "component $n", "!endprocedure", 'f("Z")');
    expect(locate(`' c\n${made}`, "Z", 4).kind).toBe("missing");
  });

  it("is missing when the line is unknown or does not name the element", () => {
    expect(locate(uml("[A]"), "A").kind).toBe("missing");
    expect(locate(uml("[A]"), "A", 7).kind).toBe("missing");
    // Made by a procedure: the reported line is inside its body.
    const source = uml("!procedure f($n)", "component $n", "!endprocedure", 'f("Z")');
    expect(locate(source, "Z", 2).kind).toBe("missing");
  });

  it("follows the element when the source moved on since the render", () => {
    const rendered = uml("[A] --> [B]");
    expect(locate(uml("' new", "[A] --> [B]"), "B", 1, rendered)).toMatchObject({ line: 2 });
    expect(locate(uml("[A] --> [C]"), "B", 1, rendered).kind).toBe("missing");
  });
});

describe("writeColors", () => {
  it("writes the colors on the declaration line and reads them back", () => {
    const colors = { fill: "DCE8FF", line: "2563EB", text: "1E3A8A" };
    const next = paint(uml("component API <<s>> {", "}", "[B]"), "API", 1, colors);
    expect(next).toBe(uml("component API <<s>> #DCE8FF;line:2563EB;text:1E3A8A {", "}", "[B]"));
    const at = locate(next, "API", 1);
    if (at.kind !== "component") throw new Error(at.kind);
    expect(readColors(next, at)).toEqual(colors);
  });

  it("writes a border or a text color without a fill", () => {
    expect(paint(uml("[A]"), "A", 1, { line: "2563EB" })).toBe(uml("[A] #line:2563EB"));
  });

  it("replaces a color and keeps the line's other settings", () => {
    const source = uml("[A] #back:red;line.dashed");
    expect(paint(source, "A", 1, BLUE)).toBe(uml("[A] #DCE8FF;line.dashed"));
    expect(paint(source, "A", 1, {})).toBe(uml("[A] #line.dashed"));
  });

  it("gives an element that is only linked a line of its own, after that link", () => {
    const source = uml("  [Web app] --> [API]", "  [API] --> [Worker]");
    expect(paint(source, "API", 1, BLUE)).toBe(
      uml("  [Web app] --> [API]", "  [API] #DCE8FF", "  [API] --> [Worker]"),
    );
  });

  it("removes the color on reset, and the line that only held it", () => {
    const linked = uml("[A] --> [B]");
    expect(paint(paint(linked, "B", 1, BLUE), "B", 1, {})).toBe(linked);
    expect(paint(uml("[A] #DCE8FF", "[A] --> [B]"), "A", 1, {})).toBe(uml("[A]", "[A] --> [B]"));
  });

  it("changes only that element's line and keeps the line endings", () => {
    expect(paint("@startuml\r\n[A]\r\n[B]\r\n@enduml", "B", 2, BLUE)).toBe(
      "@startuml\r\n[A]\r\n[B] #DCE8FF\r\n@enduml",
    );
  });
});

describe("notes, comments and links", () => {
  it("does not support a note", () => {
    const source = uml("[API] as api", "note right of api : hello", 'note "f" as N1');
    expect(locate(source, "GMN2", 2).kind).toBe("unsupported");
    expect(locate(source, "P.GMN12", 2).kind).toBe("unsupported");
    expect(locate(source, "N1", 3).kind).toBe("unsupported");
  });

  it("never writes into a commented-out line", () => {
    const source = uml("/' old", "component A", "'/", "component A");
    expect(paint(source, "A", 4, BLUE)).toBe(
      uml("/' old", "component A", "'/", "component A #DCE8FF"),
    );
  });

  it("writes on the reported line when two lines declare the element", () => {
    expect(paint(uml("component A", "[A]"), "A", 2, BLUE)).toBe(uml("component A", "[A] #DCE8FF"));
  });

  it("puts the color before a trailing comment, which PlantUML requires", () => {
    expect(paint(uml("component A /' c '/"), "A", 1, BLUE)).toBe(
      uml("component A #DCE8FF /' c '/"),
    );
    expect(paint(uml("/' c '/ [A] {", "}"), "A", 1, BLUE)).toBe(uml("/' c '/ [A] #DCE8FF {", "}"));
  });

  it.each([
    ["component A [[http://example.com]]", "A"],
    ["[B] as b <<s>> [[http://example.com/#x{tip} label]]", "b"],
    ["component A [[http://example.com]] {", "A"],
  ])("recognises a declaration with a link and puts the color after it: %s", (line, name) => {
    const painted = paint(uml(line), name, 1, BLUE);
    expect(painted).toBe(uml(line.replace(/( \{)?$/, " #DCE8FF$1")));
    expect(paint(painted, name, 1, {})).toBe(uml(line));
  });
});
