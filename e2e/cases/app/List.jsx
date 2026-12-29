// Returns an array, with no element around it.
export default function List({ items }) {
  return items.map((item) => <li key={item}>{item}</li>);
}
