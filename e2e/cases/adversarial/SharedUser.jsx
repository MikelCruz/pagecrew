import { cloneElement } from "react";
import { renderKept } from "./sharedKept.jsx";
import { renderLost } from "./sharedLost.jsx";

// Renders elements of two other files and none of its own.
export default function SharedUser() {
  return (
    <>
      {cloneElement(renderLost(), { title: "cloned" })}
      {renderKept()}
    </>
  );
}
