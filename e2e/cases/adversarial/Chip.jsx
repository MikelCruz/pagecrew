import { forwardRef } from "react";

export default forwardRef(function Chip(props, ref) {
  return <span ref={ref}>Chip</span>;
});
