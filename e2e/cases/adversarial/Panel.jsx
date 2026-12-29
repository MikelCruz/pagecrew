import { forwardRef } from "react";

export default forwardRef(function Panel({ children }, ref) {
  return <section ref={ref}>{children}</section>;
});
