import { memo } from "react";
import { useCart } from "../context/CartContext.jsx";
import Button from "./Button.jsx";
import Price from "./Price.jsx";
import Tag from "./Tag.jsx";

function ProductCard({ product, onSelect }) {
  const { add } = useCart();

  return (
    <article className="card">
      <img src={product.image} alt={product.name} width="200" height="200" />
      <h3>{product.name}</h3>
      {product.isNew && <Tag>New</Tag>}
      <Price value={product.price} />
      <div className="actions">
        <Button onClick={add}>Add to basket</Button>
        <Button variant="ghost" onClick={() => onSelect(product)}>View details</Button>
      </div>
    </article>
  );
}

export default memo(ProductCard);
