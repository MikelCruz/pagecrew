import * as parts from "./parts.jsx";

export default function RowsPlain({ rows, close }) {
  return rows.map((row) => <parts.Plain key={row.id} row={row} act={close} />);
}
