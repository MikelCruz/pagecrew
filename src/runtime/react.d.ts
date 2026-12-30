declare module "react/jsx-dev-runtime" {
  export const Fragment: symbol;
  export function jsxDEV(
    type: unknown,
    props: object,
    key: unknown,
    isStatic: boolean,
    source: { fileName?: string; lineNumber?: number; columnNumber?: number } | undefined,
    self: unknown,
  ): import("./index").ReactElement;
}
