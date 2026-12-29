import * as React from "react";
import List from "./List.jsx";

export default function ReactNamespace({ field }) {
  return React.createElement(List, { items: field.items, renderItem: (item) => <li key={item}>{item}</li> });
}
