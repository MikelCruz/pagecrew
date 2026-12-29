import { libHolder } from "./lib/plain.js";

// An element made by a library, next to its own.
export default function HolderUser() {
  return (
    <>
      {libHolder()}
      <p>Own</p>
    </>
  );
}
