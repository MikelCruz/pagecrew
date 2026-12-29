import { createRoot, hydrateRoot } from "react-dom/client";
import Late from "./Late.jsx";

export function mount(container) {
  const root = createRoot(container);
  root.render(<Late />);
  return root;
}

export const hydrate = (container) => hydrateRoot(container, <Late />);
