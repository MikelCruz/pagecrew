import { cardText } from "./cardText.jsx";
import { Theme } from "./contexts.js";

export default function ContextAroundHelper() {
  return <Theme.Provider value="dark">{cardText("helper")}</Theme.Provider>;
}
