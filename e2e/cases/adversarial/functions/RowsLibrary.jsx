import { LibButton } from "../lib/functions.js";

export default function RowsLibrary({ rows, close }) {
  return rows.map((row) => (
    <LibButton key={row.id} onPick={close}>
      {row.name}
    </LibButton>
  ));
}
