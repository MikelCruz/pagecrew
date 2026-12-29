import { createElement } from "react";
import { first, second } from "./rebuiltPair.jsx";

export default function RebuiltPairUser() {
  return (
    <>
      {first}
      {createElement(second.type, { ...second.props })}
    </>
  );
}
