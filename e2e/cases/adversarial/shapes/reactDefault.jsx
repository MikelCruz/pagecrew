import React from "react";
import List from "./List.jsx";

export default function ReactDefault({ field }) {
  return React.createElement(List, { items: field.items, renderItem: (item) => <li key={item}>{item}</li> });
}
