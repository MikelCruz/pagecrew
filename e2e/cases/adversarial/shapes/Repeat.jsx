export default function Repeat({ items, children }) {
  return <section>{items.map(children)}</section>;
}
