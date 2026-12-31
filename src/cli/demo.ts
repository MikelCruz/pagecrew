import { isInside, realish } from "../plugin/filter";
import { listServers, type ServerEntry } from "../plugin/registry";
import type { CliIo } from "./run";

/** The page has 3 s to answer the server. */
const TIMEOUT_MS = 5_000;
const NO_SERVER = "No running Vite server with pagecrew found here. Start your dev server first.";

interface Answer {
  ok: boolean;
  message: string;
}

/** What a server says, or null if it is not there. */
async function ask({ port, token }: ServerEntry, signal: AbortSignal): Promise<Answer | null> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/demo`, {
      method: "POST",
      headers: { "X-Pagecrew-Token": token },
      signal,
    });
    const { ok, message } = (await response.json()) as Partial<Answer>;
    return response.ok && typeof message === "string" ? { ok: ok === true, message } : null;
  } catch {
    return null;
  }
}

/** Starts the demo on the servers of this folder, and returns the exit code. */
export async function demo(io: CliIo): Promise<number> {
  const cwd = realish(io.cwd);
  const servers = listServers();
  // Those below only count if no app holds this folder: a broad one would start them all.
  const holding = servers.filter(({ root }) => isInside(root, cwd));
  const here = holding.length > 0 ? holding : servers.filter(({ root }) => isInside(cwd, root));

  // One that starts is enough: stop waiting for the others. Not `AbortSignal.any`, which the
  // first releases of Node 20 lack.
  const enough = new AbortController();
  const timeout = setTimeout(() => enough.abort(), TIMEOUT_MS);
  const refusals: string[] = [];
  const started = await Promise.any(
    here.map(async (server) => {
      const answer = await ask(server, enough.signal);
      if (answer?.ok) return answer.message;
      if (answer) refusals.push(answer.message);
      throw new Error("Did not start");
    }),
  ).catch(() => null);
  clearTimeout(timeout);
  enough.abort();

  if (started !== null) {
    io.out(started);
    return 0;
  }
  io.err(refusals[0] ?? NO_SERVER);
  return 1;
}
