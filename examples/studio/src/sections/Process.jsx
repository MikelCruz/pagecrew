import Section from "../components/Section.jsx";
import Step from "../components/Step.jsx";
import StepList from "../components/StepList.jsx";
import { steps } from "../data/studio.js";

// The look of this section.
const tone = "tenmoku"; // celadon, cobalt, tenmoku or ash
const layout = "row"; // row or squares
const marked = 4; // the step picked out, 1 to 4

export default function Process() {
  return (
    <Section id="process" title="How a piece is made" tone={tone} className={`steps-${layout} mark-${marked}`}>
      <StepList>
        {steps.map((step) => (
          <Step key={step.id} title={step.title} text={step.text} />
        ))}
      </StepList>
    </Section>
  );
}
