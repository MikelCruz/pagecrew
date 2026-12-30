import { LibButton } from "../lib/functions.js";

export default function SharedRow({ row, rows, close }) {
  return <LibButton onPick={close}>{`${row.name} of ${rows.length}`}</LibButton>;
}
