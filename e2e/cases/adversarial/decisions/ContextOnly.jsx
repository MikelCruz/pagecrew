import { Theme } from "./contexts.js";

export default function ContextOnly({ children }) {
  return <Theme.Provider value="dark">{children}</Theme.Provider>;
}
