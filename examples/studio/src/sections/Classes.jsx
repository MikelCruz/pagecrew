import ClassCard from "../components/ClassCard.jsx";
import Section from "../components/Section.jsx";
import { classes } from "../data/studio.js";

export default function Classes() {
  return (
    <Section id="classes" title="Evening classes">
      <div className="grid">
        {classes.map(({ id, ...item }) => (
          <ClassCard key={id} {...item} />
        ))}
      </div>
    </Section>
  );
}
