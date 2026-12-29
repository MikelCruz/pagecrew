import { createRoot } from "react-dom/client";
import ContextOnly from "./ContextOnly.jsx";
import Decisions from "./Decisions.jsx";

createRoot(document.getElementById("app")).render(
  <ContextOnly>
    <Decisions />
  </ContextOnly>,
);
