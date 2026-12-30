import * as parts from "./parts.jsx";

export default function RendersNext({ render }) {
  return <parts.CallsNext render={render} />;
}
