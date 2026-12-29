import { createElement } from "react";

// Makes React warn about missing keys, through createElement and through JSX.
export default function Unkeyed({ rest }) {
  return createElement("div", rest, [<i>one</i>, <i>two</i>], ["a", "b"].map((id) => <b>{id}</b>));
}
