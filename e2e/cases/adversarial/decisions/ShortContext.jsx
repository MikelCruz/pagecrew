import { version } from "react";
import { Theme } from "./contexts.js";

// React 19 takes the context itself as its provider.
const Scope = version.startsWith("18") ? Theme.Provider : Theme;

export default function ShortContext({ children }) {
  return <Scope value="dark">{children}</Scope>;
}
