import * as parts from "./parts.jsx";

export default function ToRef({ close }) {
  return <parts.WithRef act={close} />;
}
