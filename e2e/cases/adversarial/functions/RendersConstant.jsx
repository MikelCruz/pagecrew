import * as parts from "./parts.jsx";

export default function RendersConstant({ render }) {
  return <parts.Calls render={render} />;
}
