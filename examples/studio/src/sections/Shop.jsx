import ProductCard from "../components/ProductCard.jsx";
import Section from "../components/Section.jsx";
import { products } from "../data/products.js";

export default function Shop({ onSelect }) {
  return (
    <Section id="shop" title="From the kiln">
      <div className="grid">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} onSelect={onSelect} />
        ))}
      </div>
    </Section>
  );
}
