import React from "react";
import List from "./List.jsx";

const h = React.createElement;

export default function ReactAlias({ field }) {
  return h(List, { items: field.items, renderItem: (item) => <li key={item}>{item}</li> });
}
