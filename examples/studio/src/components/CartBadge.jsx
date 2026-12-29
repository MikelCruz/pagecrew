import { useCart } from "../context/CartContext.jsx";

export default function CartBadge() {
  const { count } = useCart();

  return <span className="cart">Basket ({count})</span>;
}
