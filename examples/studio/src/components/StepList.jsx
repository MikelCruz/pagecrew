import { Children, cloneElement } from "react";

// Numbers its children by cloning them.
export default function StepList({ children }) {
  return (
    <ol className="steps">
      {Children.map(children, (child, index) => cloneElement(child, { number: index + 1 }))}
    </ol>
  );
}
