import SharedRow from "./SharedRow.jsx";

// Gives all the data to every row.
export default function RowsShared({ rows, close }) {
  return rows.map((row) => <SharedRow key={row.id} row={row} rows={rows} close={close} />);
}
