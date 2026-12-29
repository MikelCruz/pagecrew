import { createElement } from "react";
import { renderFirst, renderSecond } from "./rebuiltPair.jsx";

export default function RebuiltPairUser() {
  const second = renderSecond();
  return (
    <>
      {renderFirst()}
      {createElement(second.type, { ...second.props })}
    </>
  );
}
