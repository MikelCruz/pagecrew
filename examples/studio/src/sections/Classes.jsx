import ClassCard from "../components/ClassCard.jsx";
import Section from "../components/Section.jsx";
import { classes } from "../data/studio.js";

// The look of this section.
const tone = "cobalt"; // celadon, cobalt, tenmoku or ash
const layout = "list"; // list or columns
const featured = "glaze"; // the class picked out: wheel, hand or glaze

export default function Classes() {
  return (
    <Section id="classes" title="Evening classes" tone={tone}>
      <div className={`grid classes-${layout}`}>
        {classes.map(({ id, ...item }) => (
          <ClassCard key={id} {...item} featured={id === featured} />
        ))}
      </div>
    </Section>
  );
}
