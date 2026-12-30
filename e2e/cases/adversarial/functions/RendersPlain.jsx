import * as parts from "./parts.jsx";

export default function RendersPlain({ render }) {
  return <parts.Calls render={render} />;
}
