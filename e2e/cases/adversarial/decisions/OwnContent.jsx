import Hello from "./Hello.jsx";
import { Theme } from "./contexts.js";

export default function OwnContent() {
  return (
    <Theme.Provider value="dark">
      <h3>Title</h3>
      <Hello />
    </Theme.Provider>
  );
}
