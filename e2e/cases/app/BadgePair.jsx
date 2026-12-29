import Badge from "./Badge.jsx";

// Only creates class elements, one of them completed by defaultProps.
export default function BadgePair() {
  return (
    <>
      <Badge />
      <Badge tone="loud" />
    </>
  );
}
