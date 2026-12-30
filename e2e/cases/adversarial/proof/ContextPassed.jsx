import { useContext } from "react";
import { Calls, Painter } from "./parts.jsx";

export default function ContextPassed() {
  const render = useContext(Painter);
  return <Calls render={render} />;
}
