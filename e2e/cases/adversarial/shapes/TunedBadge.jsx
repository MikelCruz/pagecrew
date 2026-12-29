import { memo } from "react";

export default memo(
  function TunedBadge({ label }) {
    return <span>{label}</span>;
  },
  (before, after) => before.label === after.label,
);
