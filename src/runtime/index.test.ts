import { expect, it } from "vitest";
import { type OriginStore, STORE_KEY } from "../shared/origin";

it("remembers what each part of a file hides on its own", async () => {
  Object.assign(globalThis, { __PAGECREW_ROOT__: "/app" });
  const { defineFile } = await import("./index");
  const { hidden } = (globalThis as unknown as Record<symbol, OriginStore>)[STORE_KEY];
  const define = (isHidden: boolean, query?: string) => defineFile("/app/A.jsx", { functions: {}, parts: {} }, {}, isHidden, query);

  define(true);
  define(false, "?part=1");
  expect([...hidden]).toEqual(["/app/A.jsx"]);
  define(false);
  define(true, "?part=1");
  define(false);
  expect([...hidden]).toEqual(["/app/A.jsx?part=1"]);
});

it("notes the file of an element without the query of its module", async () => {
  Object.assign(globalThis, { __PAGECREW_ROOT__: "/app" });
  const { jsxDEV } = await import("./index");
  const { props } = (globalThis as unknown as Record<symbol, OriginStore>)[STORE_KEY];
  const originOf = (fileName: string) =>
    props.get((jsxDEV("p", {}, undefined, false, { fileName, lineNumber: 1, columnNumber: 1 }, undefined) as { props: object }).props);

  expect(originOf("/app/A.jsx?tsr-split=component&t=1")).toBe("/app/A.jsx");
  expect(originOf("C:\\app\\A.jsx?part=1")).toBe("C:/app/A.jsx");
  expect(originOf("/app/c#/A#1.jsx")).toBe("/app/c#/A#1.jsx");
});
