import { Theme } from "./contexts.js";

export default function ContextAndNav({ children }) {
  return (
    <Theme.Provider value="dark">
      <nav>Menu</nav>
      {children}
    </Theme.Provider>
  );
}
