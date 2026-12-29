import React from "react";
import List from "../shapes/List.jsx";

const { useId, ...rest } = React;

export default function HiddenRest({ items }) {
  useId();
  return rest.createElement(List, { items, renderItem: (item) => <li key={item}>{item}</li> });
}
