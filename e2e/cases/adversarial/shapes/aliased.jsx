import { createElement as h, useId } from "react";
import List from "./List.jsx";

export default function Aliased({ field }) {
  useId();
  return h(List, { items: field.items, renderItem: (item) => <li key={item}>{item}</li> });
}
