import Badge from "./Badge.jsx";

// Shows the element it was given, made by its parent, or one of its own.
export default function Fallback({ given }) {
  return given ?? <Badge label="same" />;
}
