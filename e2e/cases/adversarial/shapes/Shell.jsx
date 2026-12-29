import List from "./List.jsx";

// Forwards the render prop to a second component.
export default function Shell({ items, renderItem }) {
  return (
    <div className="shell">
      <List items={items} renderItem={renderItem} />
    </div>
  );
}
