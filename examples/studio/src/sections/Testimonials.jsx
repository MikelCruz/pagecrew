import Quote from "../components/Quote.jsx";
import Section from "../components/Section.jsx";
import { quotes } from "../data/studio.js";

// The look of this section.
const tone = "celadon"; // celadon, cobalt, tenmoku or ash
const layout = "stack"; // stack or side
const size = "large"; // large or small

export default function Testimonials() {
  return (
    <Section id="notes" title="Notes from the bench" tone={tone}>
      <div className={`grid quotes-${layout} quotes-${size}`}>
        {quotes.map((quote) => (
          <Quote key={quote.id} text={quote.text} author={quote.author} />
        ))}
      </div>
    </Section>
  );
}
