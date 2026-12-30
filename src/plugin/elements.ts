import { fingerprint } from "../shared/definitions";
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

/** Whether a node declares a name for the code inside it. */
function declares(node: Node, name: string): boolean {
  const binds = (pattern: unknown) => boundNames(pattern).includes(name);
  const isDeclaredBy = (statement: unknown): boolean =>
    isNode(statement) &&
    (statement.type === "VariableDeclaration"
      ? (statement.declarations as Node[]).some(({ id }) => binds(id))
      : /^(Function|Class)Declaration$/.test(statement.type) && binds(statement.id));

  if (/Function/.test(node.type)) return binds(node.id) || (node.params as unknown[]).some(binds) || hasVar(node.body, name);
  if (node.type === "ClassExpression") return binds(node.id);
  if (node.type === "CatchClause") return binds(node.param);
  if (node.type === "BlockStatement" || node.type === "StaticBlock") return (node.body as unknown[]).some(isDeclaredBy);
  if (node.type === "SwitchStatement") return (node.cases as Node[]).some((item) => (item.consequent as unknown[]).some(isDeclaredBy));
  return isDeclaredBy(node.init) || isDeclaredBy(node.left); // Loops.
}

/** Whether a function body has a `var` with this name, at any depth. */
function hasVar(node: unknown, name: string): boolean {
  if (Array.isArray(node)) return node.some((child) => hasVar(child, name));
  if (!isNode(node) || /Function/.test(node.type)) return false;
  if (node.type === "VariableDeclaration" && node.kind === "var") {
    if ((node.declarations as Node[]).some(({ id }) => boundNames(id).includes(name))) return true;
  }
  return Object.values(node).some((child) => hasVar(child, name));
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
      return value.type === "Identifier" && reacts.has(name) && !inside.some((scope) => declares(scope, name));
    };
    if (node.type === "VariableDeclarator" && isReact(node.init) && takesCreateElement(node.id as Node)) return true;
    if (/^Assignment/.test(node.type) && isReact(node.right) && takesCreateElement(node.left as Node)) return true;
    return Object.values(node).some((value) =>
      (Array.isArray(value) ? value : [value]).some((child) => isNode(child) && search(child, inside)),
    );
  };
  return (program.body as Node[]).some((node) => search(node, []));
}

/**
 * Fingerprints of the functions and classes of a file, each with whether it holds all these
 * calls. Works on the code the browser will get.
 */
export function functionsIn(
  code: string,
  parse: (code: string) => unknown,
  calls: number[] = [],
): Record<string, boolean> {
  const functions: Record<string, boolean> = {};
  visit(parse(code) as Node, ({ type, start, end }) => {
    if (!/^(Function|ArrowFunction|Class)(Declaration|Expression)$/.test(type)) return;
    const print = fingerprint(code.slice(start, end));
    const holdsCalls = calls.length > 0 && calls.every((call) => start <= call && call < end);
    functions[print] = holdsCalls && functions[print] !== false; // Two equal functions prove nothing.
  });
  return functions;
}

export interface Redirected {
  code: string;
  /** Where the file uses `createElement`. */
  calls: number[];
}

/**
 * Makes `createElement` note the file it is called from. Compilers use it instead of the JSX
 * runtime when a key comes after a spread. Works on compiled code and returns undefined when
 * there is nothing to change. Every remaining character keeps its line and column, so the
 * source map of the input is still right.
 */
export function redirectCreateElement(
  code: string,
  file: string,
  parse: (code: string) => unknown,
): Redirected | undefined {
  if (!code.includes("createElement")) return;
  const program = parse(code) as Node;

  let output = code;
  const replace = (start: number, end: number, text = "") => {
    const blank = code.slice(start + text.length, end).replace(/[^\r\n]/g, " ");
    output = output.slice(0, start) + text + blank + output.slice(end);
  };

  const names: string[] = [];
  const calls: number[] = [];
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
  let members = false;
  for (const read of reads) {
    const object = read.object as Node;
    if (object.type !== "Identifier" || !reacts.has(object.name as string)) continue;
    if ((read.property as Node).name !== "createElement") continue;
    replace(read.start, read.end, CREATE);
    calls.push(read.start);
    members = true;
  }
  if (members) names.push(CREATE);
  if (names.length === 0) return;

  for (const statement of program.body as Node[]) {
    if (importsReact(statement)) continue;
    visit(statement, (node) => {
      if (node.type === "Identifier" && names.includes(node.name as string)) calls.push(node.start);
    });
  }

  // Imports and functions are hoisted, so the end of the file is early enough.
  const wrappers = names.map(
    (name) => `function ${name}() { return _pagecrewIn(${JSON.stringify(file)}, _pagecrewRaw, arguments); }`,
  );
  const added = [
    `import { createElement as _pagecrewRaw } from "react";`,
    `import { createElementIn as _pagecrewIn } from ${JSON.stringify(ORIGIN_IMPORT)};`,
    ...wrappers,
  ];
  return { code: [output, ...added, ""].join("\n"), calls };
}
