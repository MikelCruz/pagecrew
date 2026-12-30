import { parseAst } from "vite";
import { describe, expect, it } from "vitest";
import { fingerprint, sitesIn } from "../shared/definitions";
import { describeFile, hidesCreateElement, redirectCreateElement } from "./elements";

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
    expect(redirect('import R from "react";\nR.createElement("p");')).toContain('\n_pagecrew0_____("p");');
    expect(redirect('import * as React from "react";\nReact.createElement("p");')).toContain('\n_pagecrew0_________("p");');
    expect(redirect('import React from "react";\nconst h = React.createElement;')).toContain("const h = _pagecrewCreate    ;");
  });

  it("tells the calls apart, when the name fits", () => {
    const output = redirect('import { createElement, createElement as h } from "react";\ncreateElement(h("p")); createElement("b");')!;
    expect(output).toContain('\n_pagecrew0___(h("p")); _pagecrew1___("b");');
    expect(output).toContain('function _pagecrew1___() { return _pagecrewIn("/app/A.jsx", _pagecrewRaw, arguments, "c1"); }');
    parseAst(output);
  });

  it("minds what else has the same name", () => {
    const start = 'import { createElement } from "react";\n';
    const last = (code: string) => redirect(start + code)!.split("\n")[1];
    expect(last("const f = (createElement) => createElement();")).toBe("const f = (createElement) => createElement();");
    expect(last("const f = { createElement: 1 }, g = createElement;")).toBe("const f = { createElement: 1 }, g = createElement;");
    expect(last("{ const createElement = f; createElement(); }")).toBe("{ const createElement = f; createElement(); }");
  });

  it.each([
    ["no createElement", 'import { useId } from "react";'],
    ["another package", 'import { createElement } from "preact";'],
    ["a comment", '// import { createElement } from "react";'],
    ["a string", "const code = 'import { createElement } from \"react\"';"],
    ["a DOM call", 'import React from "react";\ndocument.createElement("p");'],
    ["a call written in two lines", 'import React from "react";\nReact\n  .createElement("p");'],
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

describe("describeFile()", () => {
  const describeCode = (code: string) => describeFile(code, parseAst(code));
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
    const known = describeCode(code.join("\n")).functions;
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

  const jsx = (type: string, line: number) => `_jsxDEV(${type}, {}, void 0, false, { fileName: _f, lineNumber: ${line}, columnNumber: 1 }, this)`;
  /** Names used by the function written as `source`, which must be in `code` as it is. */
  const usesOf = (code: string, source: string) => describeCode(code).functions[fingerprint(source)];

  it("follows the names of the file a function uses", () => {
    const code = [
      `const EMPTY = ${jsx('"p"', 1)};`,
      `const inner = () => ${jsx('"p"', 2)};`,
      `function outer() { return inner(); }`,
      `const rows = [{ body: ${jsx('"p"', 5)} }, ${jsx('"p"', 6)}];`,
      "const unused = 1;",
      "const App = () => [EMPTY, outer(), rows[0], unused];",
    ].join("\n");
    const { parts, functions, imports } = describeCode(code);

    expect(functions[fingerprint("() => [EMPTY, outer(), rows[0], unused]")]).toEqual(["EMPTY", "outer", "rows"]);
    expect(parts.EMPTY).toEqual({ sites: ["1:1"], uses: [] });
    expect(parts.outer).toEqual({ sites: [], uses: ["inner"] });
    expect(parts.rows.sites).toEqual(["5:1", "6:1"]);
    expect(parts).not.toHaveProperty("unused");
    expect(imports).toEqual([]);
  });

  it("follows imports, and what is read from them", () => {
    const code = [
      'import { useState } from "react";',
      'import { jsxDEV as _jsxDEV } from "react/jsx-dev-runtime";',
      'import ui, { row, idle } from "./ui.jsx";',
      'import * as all from "./all.jsx";',
      "const App = () => { useState(); return [row(), ui.cell.big(), all[0], all.item]; };",
    ].join("\n");
    expect(usesOf(code, "() => { useState(); return [row(), ui.cell.big(), all[0], all.item]; }")).toEqual(["row", "ui.cell.big", "all.0", "all.item"]);
    expect(describeCode(code).imports).toEqual(["row", "ui", "all"]);
  });

  it.each([
    ["parameter", "(show) => show()"],
    ["destructured parameter", "({ a: [show] }) => show()"],
    ["rest parameter", "(...show) => show()"],
    ["variable", "() => { const show = f; return show(); }"],
    ["variable declared later", "() => { if (f) { var show = f; } return show(); }"],
    ["function", "() => { return show(); function show() {} }"],
    ["caught error", "() => { try { f(); } catch (show) { show(); } }"],
    ["loop variable", "() => { for (const show of f) show(); }"],
    ["property", "() => f.show()"],
    ["key", "() => ({ show: 1 })"],
    ["component it only renders", "() => _jsxDEV(show, {})"],
    ["label", "() => { show: for (;;) break show; }"],
  ])("does not take for a helper a %s with its name", (_name, source) => {
    const code = `const show = () => ${jsx('"p"', 1)};\nconst f = [];\nconst App = ${source};`;
    expect(usesOf(code, source)).toEqual([]);
  });

  it.each([
    ["next to a scope that hides it", "() => { { const show = f; } return show(); }"],
    ["in a parameter default", "(a = show()) => a"],
    ["as a shorthand property", "() => ({ show })"],
    ["as a computed key", "() => f[show]"],
    ["as a prop", "() => _jsxDEV(f, { show: show })"],
  ])("sees a helper used %s", (_name, source) => {
    const code = `const show = () => ${jsx('"p"', 1)};\nconst f = [];\nconst App = ${source};`;
    expect(usesOf(code, source)).toEqual(["show"]);
  });

  it("knows the methods of an object by their running code", () => {
    const code = "const UI = { Title({ text }) { return text; }, async *Late() {} };";
    const { UI } = new Function(`${code} return { UI };`)() as { UI: Record<string, unknown> };
    const { functions } = describeCode(code);
    expect(functions).toHaveProperty([print(UI.Title)]);
    expect(functions).toHaveProperty([print(UI.Late)]);
  });

  it("follows what is picked from an imported map or list", () => {
    const code = 'import { maps, key } from "./maps.jsx";\nconst A = () => [maps[key](), maps[0].body, maps?.[1], maps.map(f), maps["a.b"]];';
    expect(usesOf(code, '() => [maps[key](), maps[0].body, maps?.[1], maps.map(f), maps["a.b"]]')).toEqual(["maps.*", "key", "maps.0.body", "maps.1", "maps.map"]);
  });

  it("knows the static methods of a class by their running code", () => {
    const code = "class UI { static Title({ text }) { return text; } static async Late() {} static static() {} row() {} static get Get() { return 1; } }";
    const { UI } = new Function(`${code} return { UI };`)() as { UI: Record<string, unknown> & { prototype: Record<string, unknown> } };
    const { functions } = describeCode(code);
    for (const method of [UI.Title, UI.Late, UI.static]) expect(functions).toHaveProperty([print(method)]);
    expect(functions).not.toHaveProperty([print(UI.prototype.row)]);
  });

  it("keeps only what equal functions of a file have in common", () => {
    const code = `import { row, cell } from "./ui.jsx";\nconst A = () => [row(), cell()];\nconst f = (row) => () => [row(), cell()];`;
    expect(usesOf(code, "() => [row(), cell()]")).toEqual(["cell"]);
  });

  it("is not confused by names that every object has", () => {
    expect(usesOf("const constructor = 1; const A = () => constructor;", "() => constructor")).toEqual([]);
  });

  it("finds the elements written in a function", () => {
    const code = '() => jsxDEV("p", {}, void 0, false, { fileName: _f, lineNumber: 3, columnNumber: 12 }, this)';
    expect([...sitesIn(code)]).toEqual(["3:12"]);
    expect([...sitesIn('() => [_pagecrew0___("p"), _pagecrew12("b"), _pagecrewCreate("i")]')]).toEqual(["c0", "c12"]);
  });
});
