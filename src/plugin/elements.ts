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
    if (node.type !== "ImportDeclaration" || (node.source as unknown as { value: string }).value !== "react") continue;
    const specifiers = node.specifiers as Node[];
    specifiers.forEach((specifier, index) => {
      const local = (specifier.local as Node).name as string;
      if (specifier.type !== "ImportSpecifier") {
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
    members = true;
  }
  if (members) names.push(CREATE);
  if (names.length === 0) return;

  // Imports and functions are hoisted, so the end of the file is early enough.
  const wrappers = names.map(
    (name) => `function ${name}() { return _pagecrewIn(${JSON.stringify(file)}, _pagecrewRaw, arguments); }`,
  );
  return [
    output,
    `import { createElement as _pagecrewRaw } from "react";`,
    `import { createElementIn as _pagecrewIn } from ${JSON.stringify(ORIGIN_IMPORT)};`,
    ...wrappers,
    "",
  ].join("\n");
}
