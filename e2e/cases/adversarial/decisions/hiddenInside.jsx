import * as React from "react";
import List from "../shapes/List.jsx";

export default function HiddenInside({ items }) {
  let h;
  ({ createElement: h } = React);
  return h(List, { items, renderItem: (item) => <li key={item}>{item}</li> });
}
