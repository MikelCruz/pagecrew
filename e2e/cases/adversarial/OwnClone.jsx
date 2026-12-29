import { cloneElement, useRef } from "react";
import { renderCard } from "./ownHelper.jsx";

// Clones with a ref itself, without a library.
export default function OwnClone() {
  const ref = useRef(null);
  return cloneElement(renderCard(), { ref });
}
