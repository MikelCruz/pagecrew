import { parseAst } from "vite";
import { describe, expect, it } from "vitest";
import { fingerprint, sitesIn } from "../shared/definitions";
import { functionsIn, hidesCreateElement, redirectCreateElement } from "./elements";

const redirect = (code: string) => redirectCreateElement(code, "/app/A.jsx", (source) => parseAst(source))?.code;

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

describe("hidesCreateElement()", () => {
  const hides = (code: string) => hidesCreateElement(code, (source) => parseAst(source));
  const byDefault = 'import React from "react";\n';
  const byNamespace = 'import * as React from "react";\n';

  it.each([
    ["renamed", `${byDefault}const { createElement: h } = React;`],
    ["not renamed", `${byDefault}const { createElement } = React;`],
    ["namespace", `${byNamespace}const { createElement: h } = React;`],
    ["default by name", 'import { default as R } from "react";\nconst { createElement: h } = R;'],
    ["default of the namespace", `${byNamespace}const { default: { createElement: h } } = React;`],
    ["let", `${byDefault}let { createElement: h } = React;`],
    ["var", `${byDefault}var { useId, createElement: h } = React;`],
    ["exported", `${byDefault}export const { createElement: h } = React;`],
    ["with a default", `${byDefault}const { createElement: h = null } = React;`],
    ["string key", `${byDefault}const { "createElement": h } = React;`],
    ["unknown key", `${byDefault}const key = "createElement"; const { [key]: h } = React;`],
    ["assignment", `${byDefault}let h; ({ createElement: h } = React);`],
    ["inside a function", `${byDefault}function f() { const { createElement: h } = React; }`],
    ["parameter default", `${byDefault}const f = ({ createElement: h } = React) => h("p");`],
    ["rest", `${byDefault}const { useState, ...rest } = React;`],
    ["another React elsewhere", `${byDefault}const f = (React) => React; const { createElement: h } = React;`],
  ])("sees it: %s", (_name, code) => {
    expect(hides(code)).toBe(true);
  });

  it.each([
    ["other things", `${byDefault}const { useState } = React; React.createElement("p");`],
    ["another package", 'import React from "preact";\nconst { createElement: h } = React; import "react";'],
    ["a local object", 'import { useId } from "react";\nconst React = {}; const { createElement: h } = React;'],
    ["a parameter", `${byDefault}const f = (React) => { const { createElement: h } = React; };`],
    ["a block variable", `${byDefault}{ const React = {}; const { createElement: h } = React; }`],
    ["a hoisted var", `${byDefault}function f() { const { createElement: h } = React; if (h) { var React = {}; } }`],
    ["a loop variable", `${byDefault}for (const React of []) { const { createElement: h } = React; }`],
    ["a caught error", `${byDefault}try {} catch (React) { const { createElement: h } = React; }`],
    ["another object", `${byDefault}const { createElement: h } = document;`],
    ["the rest of another object", `${byDefault}const f = ({ a, ...rest }) => rest;`],
    ["a comment", `${byDefault}// const { createElement: h } = React;`],
    ["a string", `${byDefault}const text = "const { createElement: h } = React;";`],
    ["an import", 'import { createElement as h } from "react";'],
  ])("is not fooled by %s", (_name, code) => {
    expect(hides(code)).toBe(false);
  });
});

describe("functionsIn()", () => {
  const parse = (source: string) => parseAst(source);
  const print = (value: unknown) => fingerprint(String(value));

  it("knows every kind of component by its running code", () => {
    const code = [
      "export default () => 1;",
      "function Named() { return 'ñ 🎉'; }",
      "const memoed = wrap(function Inner() { return 2; });",
      "const build = () => function Built() { return 3; };",
      "class Panel { render() { return 4; } }",
      "const Late = class { render() { return 5; } };",
      "const wrap = (value) => value;",
    ];
    const known = functionsIn(code.join("\n"), parse);
    const run = (source: string): unknown => new Function("wrap", `return ${source}`)((value: unknown) => value);

    expect(known).toHaveProperty([print(run("() => 1"))]);
    expect(known).toHaveProperty([print(run("function Named() { return 'ñ 🎉'; }"))]);
    expect(known).toHaveProperty([print(run("wrap(function Inner() { return 2; })"))]);
    expect(known).toHaveProperty([print((run("() => function Built() { return 3; }") as () => unknown)())]);
    expect(known).toHaveProperty([print(run("class Panel { render() { return 4; } }"))]);
    expect(known).toHaveProperty([print(run("class { render() { return 5; } }"))]);
    expect(known).not.toHaveProperty([print(() => "elsewhere")]);
  });

  it("does not depend on what Vite replaces later", () => {
    expect(print('() => import("./a.jsx")')).toBe(print('() => import("/src/a.jsx?t=1")'));
    expect(print("() => process.env.NODE_ENV")).toBe(print('() => "development"'));
    expect(print("() => a(this, 'b'); // c")).toBe(print('() =>\n  a(void 0, "b")'));
    expect(print("() => a({ ref: ref, b: bc })")).toBe(print("() => a({\n\tref,\n\tb: bc\n})"));
    expect(print("() => 1")).not.toBe(print("() => 2"));
  });

  it("tells which function holds every createElement call", () => {
    const holders = (code: string) => {
      const redirected = redirectCreateElement(code, "/app/A.jsx", parse)!;
      return Object.values(functionsIn(redirected.code.slice(0, code.length), parse, redirected.calls));
    };
    const start = 'import React, { createElement as h } from "react";\n';
    expect(holders(`${start}const A = () => [h("p"), React.createElement("b")]; const B = () => 1;`)).toEqual([true, false]);
    expect(holders(`${start}const A = () => h("p"); const B = (x) => h(x);`)).toEqual([false, false]);
    expect(holders(`${start}const A = () => h("p"); h("i");`)).toEqual([false]);
  });

  it("finds the elements written in a function", () => {
    const code = '() => jsxDEV("p", {}, void 0, false, { fileName: _f, lineNumber: 3, columnNumber: 12 }, this)';
    expect([...sitesIn(code)]).toEqual(["3:12"]);
  });
});
