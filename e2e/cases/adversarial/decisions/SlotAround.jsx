import { LibTooltip } from "../lib/plain.js";

// The library clones what this component received.
export default function SlotAround({ children }) {
  return <LibTooltip>{children}</LibTooltip>;
}
