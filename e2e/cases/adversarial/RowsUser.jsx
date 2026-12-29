import { LibList } from "./lib/plain.js";
import { renderRow } from "./rows.jsx";

export default function RowsUser({ items }) {
  return <LibList items={items} renderRow={renderRow} />;
}
