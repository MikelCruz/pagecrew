// Renders a fragment: two siblings with no wrapper.
export default function SectionTitle({ title }) {
  return (
    <>
      <h2 className="section-title">{title}</h2>
      <hr className="section-rule" />
    </>
  );
}
