import { cloneElement } from "react";

// Only the outer element is cloned: the paragraph keeps its origin.
export default function ClonedOuter() {
  return cloneElement(
    <div>
      <p>Inner</p>
    </div>,
    { className: "cloned-outer" },
  );
}
