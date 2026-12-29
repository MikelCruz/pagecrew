import Quote from "../components/Quote.jsx";
import Section from "../components/Section.jsx";
import { quotes } from "../data/studio.js";

export default function Testimonials() {
  return (
    <Section id="notes" title="Notes from the bench">
      <div className="grid">
        {quotes.map((quote) => (
          <Quote key={quote.id} text={quote.text} author={quote.author} />
        ))}
      </div>
    </Section>
  );
}
