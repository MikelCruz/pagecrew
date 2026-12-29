import Section from "../components/Section.jsx";
import Step from "../components/Step.jsx";
import StepList from "../components/StepList.jsx";
import { steps } from "../data/studio.js";

export default function Process() {
  return (
    <Section id="process" title="How a piece is made">
      <StepList>
        {steps.map((step) => (
          <Step key={step.id} title={step.title} text={step.text} />
        ))}
      </StepList>
    </Section>
  );
}
