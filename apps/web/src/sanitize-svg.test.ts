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

describe("sanitizeSvg keeping the drawing's own style sheet", () => {
  const styled = (css: string, attrs = "") => {
    const host = document.createElement("div");
    host.append(
      sanitizeSvg(
        `<svg xmlns="http://www.w3.org/2000/svg" id="m1" ${attrs}><style>${css}</style><rect class="node"/></svg>`,
        { keepStyle: true },
      ),
    );
    return host.innerHTML;
  };
  const cssOf = (css: string) => {
    const host = document.createElement("div");
    host.innerHTML = styled(css);
    return host.querySelector("style")?.textContent ?? "";
  };

  it("keeps rules scoped to the drawing, its url(#…) references and animations", () => {
    const out = cssOf(
      '#m1{font-family:"trebuchet ms",arial;fill:#333;}@keyframes dash{to{stroke-dashoffset:0;}}#m1 .node rect,#m1 g>path{filter:url(#m1-shadow);stroke:hsl(0, 0%, 83%);}',
    );
    for (const kept of [
      "#m1{",
      '"trebuchet ms"',
      "@keyframes dash",
      "stroke-dashoffset:0",
      "url(#m1-shadow)",
      "#m1 g>path",
    ]) {
      expect(out).toContain(kept);
    }
  });

  it.each([
    "@import url(https://evil.example/x.css);",
    '@import "https://evil.example/x.css";',
    "@font-face{font-family:x;src:url(https://evil.example/f)}",
    "@media screen{body{color:evil}}",
    "#m1 rect{fill:url(https://evil.example/x)}",
    "#m1 rect{fill:URL( 'https://evil.example/x' )}",
    "#m1 rect{fill:u\\72l(https://evil.example/x)}",
    '#m1 rect{background:image-set("https://evil.example/x" 1x)}',
    "body{color:evil}",
    "#m1 rect,body{color:evil}",
    "#m10 rect{color:evil}",
    "#m1~*{color:evil}",
    "#m1 + div{color:evil}",
    "#m1{& ~ body{color:evil}}",
    "#m1{color:red;}}body{color:evil}",
    '#m1{font-family:"a\n;}body{color:evil}',
    "#m1{fill:red}/*}*/body{color:evil}",
    "#m1{position:fixed;inset:0}",
    "@keyframes pulse{to{color:evil}}",
    "#m1 rect{width:expression(alert(1))}",
  ])("drops what could load something or reach the app: %s", (css) => {
    expect(cssOf(css)).not.toMatch(/evil|@import|@font-face|position|pulse|alert|body/i);
  });

  it("drops every style sheet of a drawing that has no id to scope it to", () => {
    const host = document.createElement("div");
    host.append(
      sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg"><style>rect{fill:red}</style></svg>', {
        keepStyle: true,
      }),
    );
    expect(host.innerHTML).not.toContain("fill:red");
  });

  it("still removes scripts, handlers, links and positioning from the elements", () => {
    const out = styled(
      "",
      'style="position: fixed; top: 0; background-color: white" onload="alert(1)"',
    );
    expect(out).not.toMatch(/position|onload|alert/);
    expect(out).toContain("background-color: white");
  });
});
