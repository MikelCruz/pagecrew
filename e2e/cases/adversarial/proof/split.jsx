import { sharedRow } from "./shared.jsx";

// Asked for with a query, as routers do to load a part of a file later.
export function Helped() {
  return sharedRow("split");
}
export const Keyed = () => ["a"].map((id) => <p {...{ title: id }} key={id}>split</p>);
