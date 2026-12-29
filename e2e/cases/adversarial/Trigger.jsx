import { cloneElement, useRef } from "react";

// Has markup of its own, but shows the element it was given.
export default function Trigger({ busy, children }) {
  const ref = useRef(null);
  const spinner = <i>Busy</i>;
  return busy ? spinner : cloneElement(children, { ref });
}
