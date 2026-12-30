import * as parts from "./parts.jsx";

export default function RowsMemo({ rows, close }) {
  return rows.map((row) => <parts.Memoed key={row.id} row={row} act={close} />);
}
