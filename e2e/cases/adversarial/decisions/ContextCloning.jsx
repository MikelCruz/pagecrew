import { cloneElement } from "react";
import { Theme } from "./contexts.js";

export default function ContextCloning({ children }) {
  return <Theme.Provider value="dark">{cloneElement(children, { title: "cloned" })}</Theme.Provider>;
}
