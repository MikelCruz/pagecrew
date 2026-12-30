import { Pass } from "./parts.jsx";
import { sharedRow } from "./shared.jsx";

export default function ChildHelper({ close }) {
  return <Pass close={close}>{sharedRow("child")}</Pass>;
}
