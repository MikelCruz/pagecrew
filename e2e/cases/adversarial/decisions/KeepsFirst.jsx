import { useState } from "react";
import Through from "./Through.jsx";

// Goes on showing the first content it received.
export default function KeepsFirst({ children }) {
  const [first] = useState(children);
  return <Through>{first}</Through>;
}
