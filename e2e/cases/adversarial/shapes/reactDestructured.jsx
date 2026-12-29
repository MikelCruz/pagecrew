import React from "react";
import List from "./List.jsx";

const { createElement: h } = React;

export default function ReactDestructured({ field }) {
  return h(List, { items: field.items, renderItem: (item) => <li key={item}>{item}</li> });
}
