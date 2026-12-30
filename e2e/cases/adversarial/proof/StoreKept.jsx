import { useSyncExternalStore } from "react";
import { store } from "./store.js";
import { Calls } from "./parts.jsx";

export default function StoreKept() {
  const render = useSyncExternalStore(store.subscribe, store.get);
  return <Calls render={render} />;
}
