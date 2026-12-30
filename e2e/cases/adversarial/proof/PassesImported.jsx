import { Calls } from "./parts.jsx";
import { sharedRow } from "./shared.jsx";

export default function PassesImported({ close }) {
  return <Calls render={sharedRow} close={close} />;
}
