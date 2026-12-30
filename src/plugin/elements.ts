import { CALL, findSites, fingerprint } from "../shared/definitions";
import type { Part } from "../shared/origin";
import { ORIGIN_IMPORT } from "./origin";

/** What this needs from the ESTree nodes that Rollup and Rolldown return. */
interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

const CREATE = "_pagecrewCreate"; // No longer than the shortest `R.createElement`.

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && typeof (value as Node).type === "string";

function visit(node: Node, enter: (node: Node) => void): void {
  enter(node);
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) visit(child, enter);
  }
}

/** Names bound by a declaration or a parameter. */
function boundNames(pattern: unknown): string[] {
  if (!isNode(pattern)) return [];
  switch (pattern.type) {
    case "Identifier":
      return [pattern.name as string];
    case "ObjectPattern":
      return (pattern.properties as Node[]).flatMap((property) => boundNames(property.value ?? property));
    case "ArrayPattern":
      return (pattern.elements as unknown[]).flatMap(boundNames);
    case "AssignmentPattern":
      return boundNames(pattern.left);
    case "RestElement":
      return boundNames(pattern.argument);
    default:
      return [];
  }
}

/** Whether an import gives the whole React object. */
const isReactObject = (specifier: Node): boolean =>
  specifier.type !== "ImportSpecifier" || (specifier.imported as Node).name === "default";

const importsReact = (node: Node): boolean =>
  node.type === "ImportDeclaration" && (node.source as unknown as { value: string }).value === "react";

/** Name of a property in a pattern, or undefined if only running the code can tell. */
function keyOf(property: Node): unknown {
  const key = property.key as Node;
  return key.type === "Identifier" && !property.computed ? key.name : key.value;
}

/** Whether taking a pattern out of React takes `createElement`, or may do so. */
function takesCreateElement(pattern: Node): boolean {
  if (pattern.type === "AssignmentPattern") return takesCreateElement(pattern.left as Node);
  if (pattern.type !== "ObjectPattern") return false;
  return (pattern.properties as Node[]).some((property) => {
    if (property.type === "RestElement") return true;
    const key = keyOf(property);
    return key === undefined || key === "createElement" || (key === "default" && takesCreateElement(property.value as Node));
  });
}

/** Names a node declares for the code inside it. */
function declaredBy(node: Node): string[] {
  const inStatement = (statement: unknown): string[] => {
    if (!isNode(statement)) return [];
    if (statement.type === "VariableDeclaration") return (statement.declarations as Node[]).flatMap(({ id }) => boundNames(id));
    return /^(Function|Class)Declaration$/.test(statement.type) ? boundNames(statement.id) : [];
  };

  if (/Function/.test(node.type)) return [...boundNames(node.id), ...(node.params as unknown[]).flatMap(boundNames), ...varsIn(node.body)];
  if (node.type === "ClassExpression") return boundNames(node.id);
  if (node.type === "CatchClause") return boundNames(node.param);
  if (node.type === "BlockStatement" || node.type === "StaticBlock") return (node.body as unknown[]).flatMap(inStatement);
  if (node.type === "SwitchStatement") return (node.cases as Node[]).flatMap((item) => (item.consequent as unknown[]).flatMap(inStatement));
  return [...inStatement(node.init), ...inStatement(node.left)]; // Loops.
}

/** Names a function body declares with `var`, at any depth. */
function varsIn(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(varsIn);
  if (!isNode(node) || /Function/.test(node.type)) return [];
  const own = node.type === "VariableDeclaration" && node.kind === "var" ? (node.declarations as Node[]).flatMap(({ id }) => boundNames(id)) : [];
  return [...own, ...Object.values(node).flatMap(varsIn)];
}

/**
 * Whether a file destructures `createElement` from React, which hides the elements it makes
 * with it. Works on compiled code.
 */
export function hidesCreateElement(code: string, parse: (code: string) => unknown): boolean {
  if (!/["']react["']/.test(code) || !/createElement|\.\.\./.test(code)) return false;
  const program = parse(code) as Node;
  const reacts = new Set(
    (program.body as Node[])
      .filter(importsReact)
      .flatMap((node) => (node.specifiers as Node[]).filter(isReactObject))
      .map(({ local }) => (local as Node).name as string),
  );
  if (reacts.size === 0) return false;

  const search = (node: Node, scopes: Node[]): boolean => {
    const inside = [...scopes, node];
    const isReact = (value: unknown): boolean => {
      if (!isNode(value)) return false;
      if (value.type === "ParenthesizedExpression") return isReact(value.expression);
      const name = value.name as string;
      return value.type === "Identifier" && reacts.has(name) && !inside.some((scope) => declaredBy(scope).includes(name));
    };
    if (node.type === "VariableDeclarator" && isReact(node.init) && takesCreateElement(node.id as Node)) return true;
    if (/^Assignment/.test(node.type) && isReact(node.right) && takesCreateElement(node.left as Node)) return true;
    return Object.values(node).some((value) =>
      (Array.isArray(value) ? value : [value]).some((child) => isNode(child) && search(child, inside)),
    );
  };
  return (program.body as Node[]).some((node) => search(node, []));
}

interface Reference {
  start: number;
  name: string;
  /** With the properties read from it, such as `ui.row`, or `icons.*` if only running it tells which. */
  path: string;
}

/** Where a file uses some of its top-level names, in order and minding scopes. */
function referencesTo(names: ReadonlySet<string>, program: Node): Reference[] {
  const found: Reference[] = [];
  const scopes: Set<string>[] = [];
  const search = (node: Node, path: string): void => {
    if (node.type === "ImportDeclaration" || node.type === "MetaProperty") return;
    if (node.type === "Identifier") {
      const name = node.name as string;
      if (names.has(name) && !scopes.some((scope) => scope.has(name))) found.push({ start: node.start, name, path: name + path });
      return;
    }
    if (node.type === "MemberExpression") {
      const { name, value } = node.property as Node;
      if (!node.computed) return search(node.object as Node, `.${name}${path}`);
      search(node.property as Node, "");
      const isKnown = /^(string|number)$/.test(typeof value) && !String(value).includes(".");
      return search(node.object as Node, `.${isKnown ? value : "*"}${path}`);
    }

    const declared = node.type === "Program" ? [] : declaredBy(node);
    if (declared.length > 0) scopes.push(new Set(declared));
    for (const [key, value] of Object.entries(node)) {
      if (key === "label" || (key === "key" && !node.computed)) continue; // Not a variable.
      for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) search(child, "");
    }
    if (declared.length > 0) scopes.pop();
  };
  search(program, "");
  return found.sort((a, b) => a.start - b.start);
}

/** The part of a sorted list that is inside a node. */
function inside<T>(list: T[], positionOf: (item: T) => number, { start, end }: Node): T[] {
  const firstFrom = (position: number) => {
    let low = 0;
    let high = list.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (positionOf(list[middle]) < position) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  return list.slice(firstFrom(start), firstFrom(end));
}

/** Modules whose functions make no element of the app. */
const isReactModule = (name: string): boolean => name === "react" || /jsx-(dev-)?runtime/.test(name);

export interface FileDescription {
  /** Fingerprint of each function and class, with the top-level names it uses. */
  functions: Record<string, string[]>;
  /** What is under the top-level names of the file. */
  parts: Record<string, Part>;
  /** Imports that some function or part uses. */
  imports: string[];
}

/**
 * Describes what each function of a file may show without being given anything. `code` is what
 * the browser will get, and `program` a tree with the same positions.
 */
export function describeFile(code: string, tree: unknown): FileDescription {
  const program = tree as Node;
  const imported = new Set<string>();
  const tops = new Map<string, Node>();
  for (const statement of program.body as Node[]) {
    if (statement.type === "ImportDeclaration") {
      if (isReactModule((statement.source as unknown as { value: string }).value)) continue;
      for (const { local } of statement.specifiers as Node[]) imported.add((local as Node).name as string);
    }
    const node = isNode(statement.declaration) ? statement.declaration : statement;
    if (/^(Function|Class)Declaration$/.test(node.type)) for (const name of boundNames(node.id)) tops.set(name, node);
    if (node.type !== "VariableDeclaration") continue;
    for (const { id, init } of node.declarations as Node[]) if (isNode(init)) for (const name of boundNames(id)) tops.set(name, init);
  }

  // The first argument of these is only a component to show, which paints its own elements.
  const shown = new Set<number>();
  visit(program, ({ type, callee, arguments: args }) => {
    if (type !== "CallExpression") return;
    const name = ((callee as Node).property as Node | undefined)?.name ?? (callee as Node).name;
    let first = (args as Node[])[0];
    if (!/jsxDEV$|^createElement$/.test(String(name)) || !first) return;
    while (first.type === "MemberExpression") first = first.object as Node;
    shown.add(first.start);
  });
  const references = referencesTo(new Set([...imported, ...tops.keys()]), program).filter(({ start }) => !shown.has(start));
  const sites = findSites(code);

  const usesOf = (node: Node): string[] => [
    ...new Set(inside(references, ({ start }) => start, node).map(({ name, path }) => (imported.has(name) ? path : name))),
  ];
  const parts: Record<string, Part> = {};
  for (const [name, node] of tops) {
    const part = { sites: inside(sites, ({ index }) => index, node).map(({ site }) => site), uses: usesOf(node) };
    if (part.sites.length > 0 || part.uses.length > 0) parts[name] = part;
  }
  const isUseful = (path: string) => imported.has(path.split(".")[0]) || Object.hasOwn(parts, path);

  const functions: Record<string, string[]> = {};
  visit(program, (node) => {
    const isMethod = (node.type === "Property" && node.method) || (node.type === "MethodDefinition" && node.static && node.kind === "method");
    if (!isMethod && !/^(Function|ArrowFunction|Class)(Declaration|Expression)$/.test(node.type)) return;
    // The code of a method, as a function, starts after `static`.
    const print = fingerprint(code.slice(node.start, node.end).replace(/^static\b(?!\s*\()/, ""));
    const uses = usesOf(node).filter(isUseful);
    // The same code may mean something else in another scope: only what both use is certain.
    functions[print] = Object.hasOwn(functions, print) ? functions[print].filter((path) => uses.includes(path)) : uses;
  });
  for (const part of Object.values(parts)) part.uses = part.uses.filter(isUseful);

  const used = [...Object.values(functions), ...Object.values(parts).map(({ uses }) => uses)].flat();
  const names = used.map((path) => path.split(".")[0]).filter((name) => imported.has(name));
  return { functions, parts, imports: [...new Set(names)] };
}

/**
 * Makes `createElement` note the file it is called from. Compilers use it instead of the JSX
 * runtime when a key comes after a spread. Works on compiled code and returns undefined when
 * there is nothing to change. Every remaining character keeps its line and column, so the
 * source map of the input is still right.
 *
 * Each call gets a function of its own when the name fits, to tell which call made an element.
 */
export function redirectCreateElement(
  code: string,
  file: string,
  parse: (code: string) => unknown,
): string | undefined {
  if (!code.includes("createElement")) return;
  const program = parse(code) as Node;

  let output = code;
  const replace = (start: number, end: number, text = "") => {
    const blank = code.slice(start + text.length, end).replace(/[^\r\n]/g, " ");
    output = output.slice(0, start) + text + blank + output.slice(end);
  };

  const names: string[] = [];
  const reacts = new Set<string>();
  for (const node of program.body as Node[]) {
    if (!importsReact(node)) continue;
    const specifiers = node.specifiers as Node[];
    specifiers.forEach((specifier, index) => {
      const local = (specifier.local as Node).name as string;
      if (isReactObject(specifier)) {
        reacts.add(local);
      } else if ((specifier.imported as Node).name === "createElement") {
        names.push(local);
        // Up to the next one, to take the comma too.
        replace(specifier.start, specifiers[index + 1]?.start ?? specifier.end);
      }
    });
  }

  const reads: Node[] = [];
  const written = new Set<unknown>();
  if (reacts.size > 0) {
    visit(program, (node) => {
      if (node.type === "VariableDeclarator" || /^(Function|Class)/.test(node.type)) {
        for (const name of boundNames(node.id)) reacts.delete(name);
      }
      if (node.type === "CatchClause") for (const name of boundNames(node.param)) reacts.delete(name);
      if (Array.isArray(node.params)) for (const name of node.params.flatMap(boundNames)) reacts.delete(name);
      if (node.type === "AssignmentExpression") written.add(node.left);
      if (node.type === "UnaryExpression") written.add(node.argument);
      if (node.type === "MemberExpression" && !node.computed && !written.has(node)) reads.push(node);
    });
  }
  const members = reads.filter(({ object, property, start, end }) => {
    if (/[\r\n]/.test(code.slice(start, end))) return false; // No name would keep its lines.
    const { type, name } = object as Node;
    return type === "Identifier" && reacts.has(name as string) && (property as Node).name === "createElement";
  });
  if (names.length === 0 && members.length === 0) return;

  const direct = new Set(referencesTo(new Set(names), program).map(({ start }) => start));
  const taken = new Set(members);
  const calls: string[] = [];
  visit(program, ({ type, callee }) => {
    if (type !== "CallExpression") return;
    const called = callee as Node;
    if (!taken.has(called) && !(called.type === "Identifier" && direct.has(called.start))) return;
    // With the same length, because Vite may print the file again and lose any space added.
    const length = called.end - called.start;
    const name = `${CALL}${calls.length}`.padEnd(length, "_");
    if (name.length > length) return;
    replace(called.start, called.end, name);
    taken.delete(called);
    calls.push(name);
  });
  for (const { start, end } of taken) replace(start, end, CREATE);
  if (taken.size > 0) names.push(CREATE);

  // Imports and functions are hoisted, so the end of the file is early enough.
  const wrappers = names.map(
    (name) => `function ${name}() { return _pagecrewIn(${JSON.stringify(file)}, _pagecrewRaw, arguments); }`,
  );
  const added = [
    `import { createElement as _pagecrewRaw } from "react";`,
    `import { createElementIn as _pagecrewIn } from ${JSON.stringify(ORIGIN_IMPORT)};`,
    ...wrappers,
    ...calls.map(
      (name, index) => `function ${name}() { return _pagecrewIn(${JSON.stringify(file)}, _pagecrewRaw, arguments, "c${index}"); }`,
    ),
  ];
  return [output, ...added, ""].join("\n");
}
