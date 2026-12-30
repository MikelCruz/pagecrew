import * as parts from "./parts.jsx";

export default function RendersThird({ render }) {
  return <parts.Calls render={render} />;
}
