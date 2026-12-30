import * as parts from "./parts.jsx";

export default function RendersDeeper({ render }) {
  return <parts.Pass><parts.Calls render={render} /></parts.Pass>;
}
