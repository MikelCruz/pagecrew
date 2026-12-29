import Card from "./Card.jsx";

export default function KeyedBare({ items }) {
  return items.map((item) => <Card {...item} key={item.id} />);
}
