import { useEffect, useState } from "react";
import Through from "./Through.jsx";

// Creates the element while nothing renders.
export default function MadeInEffect({ children }) {
  const [shown, setShown] = useState(null);
  useEffect(() => setShown(<Through>{children}</Through>), []);
  return shown;
}
