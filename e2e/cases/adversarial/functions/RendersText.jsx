import * as parts from "./parts.jsx";

export default function RendersText({ render }) {
  return <parts.Calls render={render} />;
}
