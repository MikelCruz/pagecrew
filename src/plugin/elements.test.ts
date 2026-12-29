import { parseAst } from "vite";
import { describe, expect, it } from "vitest";
import { redirectCreateElement } from "./elements";

const redirect = (code: string) => redirectCreateElement(code, "/app/A.jsx", (source) => parseAst(source));

/** The rewritten part, without what is added at the end. */
const body = (code: string) => redirect(code)?.split("\n").slice(0, code.split("\n").length);

describe("redirectCreateElement()", () => {
  it.each([
    ['import { createElement } from "react";', ["createElement"]],
    ['import { createElement as h, useId } from "react";', ["h"]],
    ['import React, { useId, createElement as _c } from "react";', ["_c"]],
    ['import { createElement, createElement as again, useId } from "react";', ["createElement", "again"]],
  ])("takes over the import: %s", (code, names) => {
    const output = redirect(code)!;
    parseAst(output);
    for (const name of names) expect(output).toContain(`function ${name}() { return _pagecrewIn("/app/A.jsx"`);
    if (code.includes("useId")) expect(output.split("\n")[0]).toContain("useId");
    expect(output.split("\n")[0]).not.toContain("createElement");
  });

  it("keeps every other character in place", () => {
    const code = [
      'import React, {',
      "  createElement as h, // comment",
      "  useId,",
      '} from "react";',
      'const a = h("p"), b = React.createElement("i", null, "x");',
      "const c = 1;",
    ].join("\n");
    const lines = body(code)!;

    expect(lines[2]).toBe("  useId,");
    expect(lines[4].indexOf('("i"')).toBe(code.split("\n")[4].indexOf('("i"'));
    expect(lines[5]).toBe("const c = 1;");
    parseAst(redirect(code)!);
  });

  it("follows uses through the default and namespace imports", () => {
    expect(redirect('import R from "react";\nR.createElement("p");')).toContain('\n_pagecrewCreate("p");');
    expect(redirect('import * as React from "react";\nReact.createElement("p");')).toContain('\n_pagecrewCreate    ("p");');
    expect(redirect('import React from "react";\nconst h = React.createElement;')).toContain("const h = _pagecrewCreate    ;");
  });

  it.each([
    ["no createElement", 'import { useId } from "react";'],
    ["another package", 'import { createElement } from "preact";'],
    ["a comment", '// import { createElement } from "react";'],
    ["a string", "const code = 'import { createElement } from \"react\"';"],
    ["a DOM call", 'import React from "react";\ndocument.createElement("p");'],
    ["an assignment", 'import React from "react";\nReact.createElement = null;'],
    ["a shadowed name", 'import React from "react";\nexport const f = (React) => React.createElement("p");'],
    ["a destructured shadow", 'import React from "react";\nfunction f({ a: [React] }) { return React.createElement("p"); }'],
  ])("leaves %s alone", (_name, code) => {
    expect(redirect(code)).toBeUndefined();
  });
});
