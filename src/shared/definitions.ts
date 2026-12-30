// Tells which file a function is from by its own code. The plugin takes a fingerprint of each
// function of a file, and the client takes one of the component it finds on the page.

/**
 * What may change in a function after the plugin has seen it. Vite replaces import paths and the
 * mode, and to replace the mode it may print the whole file again.
 */
const UNSTABLE = new RegExp(
  [
    /"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'/, // First: a string may look like any other.
    /\/\/.*|\/\*[^]*?\*\//,
    /process\.env\.NODE_ENV|\bthis\b|\bvoid 0\b|\bundefined\b/,
    /[\s();,]+/,
  ]
    .map(({ source }) => source)
    .join("|"),
  "g",
);

/** `{ ref: ref }`, which may be printed as `{ ref }`. */
const SHORTHAND = /(?<![\w$])([\w$]+):\s*\1(?![\w$])/g;

/** Equal functions of two files get the same one, so it says where a function may be from. */
export function fingerprint(code: string): string {
  const text = code.replace(SHORTHAND, "$1").replace(UNSTABLE, "");
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charCodeAt(index);
    a = Math.imul(a ^ char, 2654435761);
    b = Math.imul(b ^ char, 1597334677);
  }
  return [text.length, a >>> 0, b >>> 0].map((part) => part.toString(36)).join(".");
}

/** Position of an element in its source file. */
export const siteOf = (line: unknown, column: unknown): string => `${line}:${column}`;

/** What the plugin calls instead of `createElement`: its name is the position of the call. */
export const CALL = "_pagecrew";

export interface Site {
  site: string;
  /** Where it is in the code that runs. */
  index: number;
}

/** The elements written in some code, in order. Compilers leave the position of each one there. */
export function findSites(code: string): Site[] {
  const found = code.matchAll(/lineNumber:\s*(\d+),\s*columnNumber:\s*(\d+)|\b_pagecrew(\d+)_*\b/g);
  return Array.from(found, ({ 1: line, 2: column, 3: call, index }) => ({ site: call ? `c${call}` : siteOf(line, column), index }));
}

export const sitesIn = (code: string): Set<string> => new Set(findSites(code).map(({ site }) => site));
