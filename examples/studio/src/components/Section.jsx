import SectionTitle from "./SectionTitle.jsx";

// tone is the glaze of the section: celadon, cobalt, tenmoku or ash.
export default function Section({ id, title, tone = "celadon", className = "", children }) {
  return (
    <section className={`section tone-${tone} ${className}`.trim()} id={id}>
      <SectionTitle title={title} />
      {children}
    </section>
  );
}
