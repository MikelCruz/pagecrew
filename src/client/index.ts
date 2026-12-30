/// <reference types="vite/types/importMeta.d.ts" />
import type { AgentView } from "../shared/types";

export { listRenderedFiles, resolveFile } from "./resolve";

type OnArrived = (id: string, seq: number) => void;

/** Shows the agents. There are no cursors yet, so each one arrives as soon as it is known. */
function createView(onArrived: OnArrived): { update(agents: AgentView[]): void } {
  let shown = new Map<string, number>();
  return {
    update(agents) {
      const before = shown;
      shown = new Map(agents.map(({ id, seq }) => [id, seq]));
      for (const [id, seq] of shown) if (before.get(id) !== seq) onArrived(id, seq);
    },
  };
}

// Missing if the server has hot updates turned off.
const hot = import.meta.hot;
if (hot) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const sendStatus = () =>
    hot.send("pagecrew:status", { visible: document.visibilityState === "visible", reduced: motion.matches });
  const view = createView((id, seq) => hot.send("pagecrew:arrived", { id, seq }));

  let failed = false;
  hot.on("pagecrew:state", ({ agents }: { agents: AgentView[] }) => {
    try {
      view.update(agents);
    } catch (error) {
      // Vite would report it as an error of the app.
      if (!failed) console.warn("[pagecrew] Could not show the agents.", error);
      failed = true;
    }
  });
  document.addEventListener("visibilitychange", sendStatus);
  motion.addEventListener("change", sendStatus);

  // The server counts on this tab only once it knows its status.
  sendStatus();
  hot.send("pagecrew:hello", {});
}
