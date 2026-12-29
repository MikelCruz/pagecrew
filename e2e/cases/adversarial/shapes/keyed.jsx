import Card from "./Card.jsx";

export default function Keyed({ items }) {
  return (
    <div>
      {items.map((item) => (
        <Card {...item} key={item.id} />
      ))}
    </div>
  );
}
