import { forwardRef } from "react";

export default forwardRef(function Field({ label }, ref) {
  return (
    <label className="field">
      {label} <input ref={ref} />
    </label>
  );
});
