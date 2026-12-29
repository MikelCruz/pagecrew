// Renders itself inside itself.
export default function Tree({ items }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item.name}>
          <span>{item.name}</span>
          {item.items && <Tree items={item.items} />}
        </li>
      ))}
    </ul>
  );
}
