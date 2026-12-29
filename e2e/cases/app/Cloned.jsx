import { cloneElement } from "react";

// Everything it paints goes through cloneElement.
export default function Cloned() {
  return cloneElement(<button type="button">Clone</button>, { className: "cloned" });
}
