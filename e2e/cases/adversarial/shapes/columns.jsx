import Table from "./Table.jsx";

// The function that paints is inside an object, inside an array.
export const table = <Table rows={["r"]} columns={[{ cell: (row) => <b key={row}>{row}</b> }]} />;
