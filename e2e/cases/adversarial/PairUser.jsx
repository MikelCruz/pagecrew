import { cloneElement, useRef } from "react";
import { first, second } from "./pair.jsx";

export default function PairUser() {
  const ref = useRef(null);
  return (
    <>
      {first}
      {cloneElement(second, { ref })}
    </>
  );
}
