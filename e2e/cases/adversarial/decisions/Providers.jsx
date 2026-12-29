import ContextOnly from "./ContextOnly.jsx";
import TwoContexts from "./TwoContexts.jsx";

export default function Providers({ children }) {
  return (
    <ContextOnly>
      <TwoContexts>{children}</TwoContexts>
    </ContextOnly>
  );
}
