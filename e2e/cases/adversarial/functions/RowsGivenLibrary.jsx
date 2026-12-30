import { LibButton } from "../lib/functions.js";

export default function RowsGivenLibrary({ children, close }) {
  return children.map((child) => (
    <LibButton key={child.key} onPick={close}>
      {child}
    </LibButton>
  ));
}
