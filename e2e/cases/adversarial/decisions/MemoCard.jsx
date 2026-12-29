import { memo } from "react";

export default memo(function MemoCard({ label }) {
  return <b>{label}</b>;
});
