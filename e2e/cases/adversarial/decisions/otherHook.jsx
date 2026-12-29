import React from "react";

const { useId } = React;
const text = "const { createElement } = React";

// Not taken from React: const { createElement } = React;
export default function OtherHook() {
  return <p id={useId()}>{text}</p>;
}
