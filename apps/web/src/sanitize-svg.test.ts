import { describe, expect, it } from "vitest";
import { sanitizeSvg } from "./sanitize-svg";

const clean = (inner: string) => {
  const host = document.createElement("div");
  host.append(
    sanitizeSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">${inner}</svg>`,
    ),
  );
  return host.innerHTML;
};

describe("sanitizeSvg", () => {
  it("keeps the drawing and what identifies its elements", () => {
    const out = clean(
      '<defs><linearGradient id="g"/></defs><g class="entity" data-qualified-name="A" data-source-line="1"><rect fill="url(#g)" style="stroke:#181818;"/><text textLength="9">A</text></g><image xlink:href="data:image/png;base64,AA=="/>',
    );
    for (const kept of [
      'class="entity"',
      'data-qualified-name="A"',
      'data-source-line="1"',
      'fill="url(#g)"',
      "stroke:#181818",
      ">A</text>",
      "data:image/png",
    ]) {
      expect(out).toContain(kept);
    }
  });

  it.each([
    "<script>alert(1)</script>",
    '<rect onclick="alert(1)" onload="alert(1)"/>',
    '<a href="javascript:alert(1)"><text>x</text></a>',
    '<a xlink:href="https://evil.example"><text>x</text></a>',
    '<image href="https://evil.example/x.png"/>',
    "<style>@import url(https://evil.example/x.css);</style>",
    '<foreignObject><img src="x" onerror="alert(1)"/></foreignObject>',
    '<rect style="fill:url(https://evil.example/x)"/>',
    '<rect fill="url(https://evil.example/x)"/>',
    '<rect style="fill:u\\72l(https://evil.example/x)"/>',
    '<set attributeName="href" to="javascript:alert(1)"/>',
  ])("removes what could run or load something: %s", (inner) => {
    expect(clean(inner)).not.toMatch(/alert|evil|onclick|onload|<style|foreignObject|<set/i);
  });
});
