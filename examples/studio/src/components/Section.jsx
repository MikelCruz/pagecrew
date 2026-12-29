import SectionTitle from "./SectionTitle.jsx";

export default function Section({ id, title, children }) {
  return (
    <section className="section" id={id}>
      <SectionTitle title={title} />
      {children}
    </section>
  );
}
