// Stands in for a published library: no JSX, so its elements have no known origin.
import { cloneElement, createContext, createElement, useContext, useRef } from "react";

const Settings = createContext(null);

export function LibProvider({ children }) {
  return createElement(Settings.Provider, { value: "settings" }, children);
}

export function LibFrame({ children }) {
  return createElement("div", { className: "lib-frame" }, children);
}

export function LibList({ items, renderRow }) {
  return createElement(
    "div",
    { className: "lib-list" },
    items.map(renderRow),
    createElement("div", { className: "lib-scrollbar" }),
  );
}

// Like a tooltip or a slot: adds a ref to the element it is given.
export function LibTooltip({ children }) {
  const ref = useRef(null);
  return cloneElement(children, { ref });
}

// Builds the element again instead of cloning it.
export function LibRebuild({ children }) {
  return createElement(children.type, { ...children.props });
}

// Builds the element again around other content.
export function LibRefill({ children, content }) {
  return createElement(children.type, { ...children.props }, content);
}

// Keeps the element and replaces its content.
export function LibReplace({ children, content }) {
  const ref = useRef(null);
  return cloneElement(children, { ref }, content);
}

export function libHolder() {
  return createElement("div", { className: "lib-holder" });
}

// A router: creates a page from a reference to its component.
export function LibRoute({ component }) {
  return createElement(component, { path: "/" });
}

// Calls the render prop and adds nothing.
export function LibBareList({ items, renderItem }) {
  return items.map(renderItem);
}

// Creates every row from a component, and hands it a callback.
export function LibVirtualList({ count, row }) {
  const onSelect = () => {};
  const rows = Array.from({ length: count }, (_, index) => createElement(row, { key: index, index, onSelect }));
  return createElement("div", { className: "lib-virtual" }, rows);
}

function LibClientScope({ client, children }) {
  return createElement(Settings.Provider, { value: client }, children);
}

export function LibClientProvider({ client, children }) {
  return createElement(LibClientScope, { client }, children);
}

export const useLibClient = () => useContext(Settings);

// Shows the element it was given, or creates one.
export function LibFallback({ given, component, label }) {
  return given ?? createElement(component, { label });
}
