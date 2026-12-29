import { LibBareList } from "../lib/plain.js";

export default function Headless({ items }) {
  return <LibBareList items={items} renderItem={(item) => <em key={item.id}>{item.id}</em>} />;
}
