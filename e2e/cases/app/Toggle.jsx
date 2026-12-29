import { useState } from "react";

export default function Toggle() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(!open)}>Toggle</button>
      {open && <div className="panel">Panel</div>}
    </>
  );
}
