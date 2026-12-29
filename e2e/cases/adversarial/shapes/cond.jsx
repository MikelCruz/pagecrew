import Badge from "./Badge.jsx";
import { adminBadge } from "./adminBadge.jsx";

export default function Cond() {
  return (
    <>
      <Badge label="mine" />
      {adminBadge()}
    </>
  );
}
