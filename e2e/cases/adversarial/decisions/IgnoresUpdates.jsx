import { memo } from "react";
import Through from "./Through.jsx";

export default memo(
  function IgnoresUpdates({ children }) {
    return <Through>{children}</Through>;
  },
  () => true,
);
