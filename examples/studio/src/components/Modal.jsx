import { createPortal } from "react-dom";
import Button from "./Button.jsx";

export default function Modal({ title, onClose, children }) {
  return createPortal(
    <div className="backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        {children}
        <Button onClick={onClose}>Close</Button>
      </div>
    </div>,
    document.body,
  );
}
