import { LibBareList } from "../lib/plain.js";

export default function PassesImported({ renderItem }) {
  return <LibBareList items={["passed"]} renderItem={renderItem} />;
}
