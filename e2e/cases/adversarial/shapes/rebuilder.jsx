import { createElement } from "react";
import { nestedRebuilt } from "./nestedRebuilt.jsx";

export default function Rebuilder({ field }) {
  const element = nestedRebuilt(field);
  return createElement(element.type, { ...element.props });
}
