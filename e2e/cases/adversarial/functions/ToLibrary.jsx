import { LibButton } from "../lib/functions.js";

export default function ToLibrary({ close }) {
  return <LibButton onPick={close}>Pick</LibButton>;
}
