import { LibBareList } from "../lib/plain.js";

export default function PassesRender({ renderItem }) {
  return <LibBareList items={["a"]} renderItem={renderItem} />;
}
