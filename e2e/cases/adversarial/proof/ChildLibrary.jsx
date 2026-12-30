import { flexCell } from "../lib/proof.js";
import { Pass } from "./parts.jsx";

export default function ChildLibrary({ close }) {
  return <Pass close={close}>{flexCell("child")}</Pass>;
}
