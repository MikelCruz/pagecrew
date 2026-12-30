import HelpedRow from "./HelpedRow.jsx";

/** Each row receives a function of its own. */
export default function RowsHelped({ rows, close }) {
  return rows.map((row) => <HelpedRow key={row.id} row={row} act={() => close(row)} />);
}
