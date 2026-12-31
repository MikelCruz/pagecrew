/// <reference types="vite/types/importMeta.d.ts" />
import type { AgentView } from "../shared/types";
import { createOverlay } from "./overlay";
import { resolveFile } from "./resolve";
import { tourFiles } from "./tour";

export { listRenderedFiles, resolveFile } from "./resolve";

const HIDDEN_ANSWER_MS = 500;

// Missing if the server has hot updates turned off.
const hot = import.meta.hot;
if (hot) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  // Vite logs an error for what is sent while its server is down.
  let connected = true;
  const send = (event: string, data: object) => {
    if (connected) hot.send(event, data);
  };
  const sendStatus = () =>
    send("pagecrew:status", { visible: document.visibilityState === "visible", reduced: motion.matches });
  const show = () =>
    createOverlay({
      resolve: resolveFile,
      onArrived: (id, seq) => send("pagecrew:arrived", { id, seq }),
      reduced: motion.matches,
    });

  // Before the overlay listens, so that a tab says it is visible before it says who has arrived.
  document.addEventListener("visibilitychange", sendStatus);
  let overlay = show();
  let agents: AgentView[] = [];
  hot.on("pagecrew:state", (state: { agents: AgentView[] }) => {
    agents = state.agents;
    overlay.update(agents);
  });
  motion.addEventListener("change", () => {
    sendStatus();
    overlay.destroy();
    overlay = show();
    overlay.update(agents);
  });

  hot.on("pagecrew:demo", () => {
    const answer = () => send("pagecrew:demo-files", { files: tourFiles() });
    // The first list wins, so a tab nobody is looking at lets a visible one go first.
    if (document.visibilityState === "visible") answer();
    else setTimeout(answer, HIDDEN_ANSWER_MS);
  });

  /** The server counts on this tab only once it knows its status. */
  const greet = () => {
    sendStatus();
    send("pagecrew:hello", {});
  };
  hot.on("vite:ws:disconnect", () => {
    connected = false;
  });
  hot.on("vite:ws:connect", () => {
    if (connected) return;
    connected = true;
    greet();
  });
  greet();
}
