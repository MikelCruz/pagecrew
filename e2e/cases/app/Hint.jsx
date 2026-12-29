import { createPortal } from "react-dom";

// One element in place and another through a portal.
export default function Hint() {
  return (
    <>
      <button type="button">Help</button>
      {createPortal(<div className="hint">Hint text</div>, document.body)}
    </>
  );
}
