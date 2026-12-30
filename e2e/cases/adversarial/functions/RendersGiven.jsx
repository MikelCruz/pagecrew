import * as parts from "./parts.jsx";

export default function RendersGiven({ render }) {
  return <parts.Calls render={render} />;
}
