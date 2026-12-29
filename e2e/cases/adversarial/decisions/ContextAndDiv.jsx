import { Theme } from "./contexts.js";

export default function ContextAndDiv({ children }) {
  return (
    <Theme.Provider value="dark">
      <div>{children}</div>
    </Theme.Provider>
  );
}
