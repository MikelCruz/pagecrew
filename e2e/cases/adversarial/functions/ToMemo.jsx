import * as parts from "./parts.jsx";

export default function ToMemo({ close }) {
  return <parts.Memoed act={close} />;
}
