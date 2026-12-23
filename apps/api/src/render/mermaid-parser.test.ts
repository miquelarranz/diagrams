import { describe, expect, it } from "vitest";
import { createMermaidChecker } from "./mermaid-parser";

const script = (body: string) =>
  new URL(
    `data:text/javascript,${encodeURIComponent(
      `import { parentPort } from "node:worker_threads";
       parentPort.on("message", (source) => { ${body} });`,
    )}`,
  );

describe("createMermaidChecker", () => {
  const check = createMermaidChecker();

  it.each([
    ["flowchart", "flowchart LR\n  A --> B"],
    ["sequence", "sequenceDiagram\n  A->>B: hi"],
    ["class", "classDiagram\n  class A {\n    +run()\n  }"],
    ["state", "stateDiagram-v2\n  [*] --> A"],
    ["er", "erDiagram\n  A ||--o{ B : has"],
    ["gantt", "gantt\n  section s\n  t : 2024-01-01, 3d"],
    ["mindmap", "mindmap\n  root((r))\n    a"],
    ["pie", 'pie\n  "a" : 1'],
  ])("accepts a valid %s diagram", async (_, source) => {
    expect(await check(source)).toBeNull();
  });

  it.each([
    ["class", "classDiagram\n  class A {", /Parse error|Lexical error|Expecting/],
    ["state", "stateDiagram-v2\n  [*] --> ", /Parse error/],
    ["pie", "pie\n  nonsense", /Pars|error/i],
  ])("reports an invalid %s diagram", async (_, source, message) => {
    expect(await check(source)).toMatch(message);
  });

  it("keeps each answer with its own source when called at once", async () => {
    const [bad, good] = await Promise.all([check("hello"), check("flowchart LR\n  A --> B")]);
    expect(bad).toMatch(/No diagram type/);
    expect(good).toBeNull();
  });

  it("reports source the browser would refuse as too long", async () => {
    expect(await check(`flowchart LR\n%% ${"x".repeat(50_000)}`)).toMatch(/more than 50000/);
  });

  it("lets source through when parsing takes too long, and recovers", async () => {
    const slow = createMermaidChecker({
      timeoutMs: 500,
      workerUrl: script(`if (source === "hang") for (;;); parentPort.postMessage("seen");`),
    });
    expect(await slow("hang")).toBeNull();
    expect(await slow("next")).toBe("seen");
  });

  it("lets source through when the worker dies, and recovers", async () => {
    const crashing = createMermaidChecker({
      workerUrl: script(
        `if (source === "boom") throw new Error("boom"); parentPort.postMessage("seen");`,
      ),
    });
    expect(await crashing("boom")).toBeNull();
    expect(await crashing("next")).toBe("seen");
  });
});
