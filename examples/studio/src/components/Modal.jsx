import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Button from "./Button.jsx";

const FOCUSABLE = "a[href], button, input, select, textarea";

export default function Modal({ title, onClose, children }) {
  const dialog = useRef(null);

  // Focus moves in on opening, and goes back where it was on closing.
  useEffect(() => {
    const opener = document.activeElement;
    dialog.current.querySelector(FOCUSABLE).focus();
    return () => opener.focus();
  }, []);

  function handleKeyDown(event) {
    if (event.key === "Escape") return onClose();
    if (event.key !== "Tab") return;
    const items = dialog.current.querySelectorAll(FOCUSABLE);
    const first = items[0];
    const last = items[items.length - 1];
    const edge = event.shiftKey ? first : last;
    if (document.activeElement === edge || document.activeElement === dialog.current) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  // A press outside the dialog must not take the focus away from it.
  function keepFocus(event) {
    if (event.target === event.currentTarget) event.preventDefault();
  }

  return createPortal(
    <div className="backdrop" onKeyDown={handleKeyDown} onMouseDown={keepFocus}>
      <div ref={dialog} className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <h3>{title}</h3>
        {children}
        <Button onClick={onClose}>Close</Button>
      </div>
    </div>,
    document.body,
  );
}
