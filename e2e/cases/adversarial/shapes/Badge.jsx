import { memo } from "react";

export default memo(function Badge({ label }) {
  return <span>{label}</span>;
});
