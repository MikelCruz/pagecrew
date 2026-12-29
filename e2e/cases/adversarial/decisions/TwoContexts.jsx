import { Cart, Theme } from "./contexts.js";

export default function TwoContexts({ children }) {
  return (
    <Theme.Provider value="dark">
      <Cart.Provider value={1}>{children}</Cart.Provider>
    </Theme.Provider>
  );
}
