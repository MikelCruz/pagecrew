// Stands in for a library compiled with the production JSX runtime.
import { jsx, jsxs } from "react/jsx-runtime";

export function RuntimeFrame({ children }) {
  return jsx("div", { className: "runtime-frame", children });
}

export function RuntimeList({ items, renderRow }) {
  return jsxs("div", {
    className: "runtime-list",
    children: [items.map(renderRow), jsx("div", { className: "runtime-scrollbar" }, "scrollbar")],
  });
}
