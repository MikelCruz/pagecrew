import Button from "./Button.jsx";

export default function ClassCard({ title, when, price, seats, featured }) {
  return (
    <article className={featured ? "card card-featured" : "card"}>
      <h3>{title}</h3>
      <p>{when}</p>
      <p className="price">{price}</p>
      <p>{seats} seats</p>
      <Button variant="ghost">Book a seat</Button>
    </article>
  );
}
