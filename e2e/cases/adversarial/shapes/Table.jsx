export default function Table({ rows, columns }) {
  return <section>{rows.map((row) => columns.map((column) => column.cell(row)))}</section>;
}
