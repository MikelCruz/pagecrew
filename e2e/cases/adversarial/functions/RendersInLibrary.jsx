import { LibCalls } from "../lib/functions.js";

export default function RendersInLibrary({ render }) {
  return <LibCalls render={render} />;
}
