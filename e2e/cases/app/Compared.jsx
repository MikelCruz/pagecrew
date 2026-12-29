import { memo } from "react";

// A custom comparison makes React keep a separate fiber for memo.
export default memo(
  function Compared({ label }) {
    return <p className="compared">{label}</p>;
  },
  (before, after) => before.label === after.label,
);
