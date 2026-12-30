import { LibCalls } from "../lib/functions.js";

export default function RendersPlainInLibrary({ render }) {
  return <LibCalls render={render} />;
}
