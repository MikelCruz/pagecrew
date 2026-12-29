// Has markup of its own, but shows only what it was given.
export default function Mixed({ ready, children }) {
  return ready ? children : <p>Loading</p>;
}
