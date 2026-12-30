import { ViewOr } from "./parts.jsx";

export default function SameView({ render }) {
  return <ViewOr render={render} kind="list" />;
}
