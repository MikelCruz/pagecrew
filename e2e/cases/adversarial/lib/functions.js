// Library components that receive functions. No JSX, so their elements have no known origin.
import { createElement } from "react";

export function LibButton({ onPick, children }) {
  return createElement("div", { className: "lib-button", onClick: onPick }, children);
}

export function LibCalls({ render }) {
  return render("library");
}

export const withLibrary = (Wrapped) =>
  function WithLibrary(props) {
    return createElement(Wrapped, props);
  };
