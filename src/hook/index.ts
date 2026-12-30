import { request } from "node:http";
import { listServers, type ServerEntry } from "../plugin/registry";
import { pickServers, toEvent } from "./route";

// Claude Code runs this script around every tool call. Whatever happens, it ends in
// time, with code 0 and without printing.
const quit = () => process.exit(0);
setTimeout(quit, 300);
// Node reports unhandled rejections here too.
process.on("uncaughtException", quit);

async function readInput(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

/** Resolves when the server answers or fails: there is nothing to do about either. */
function send(body: string, { port, token }: ServerEntry): Promise<void> {
  return new Promise((resolve) => {
    const req = request({
      host: "127.0.0.1",
      port,
      path: "/event",
      method: "POST",
      // The shared agent may be set, through the environment, to use a proxy.
      agent: false,
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
        "X-Pagecrew-Token": token,
      },
    });
    req.on("response", () => resolve());
    req.on("error", () => resolve());
    req.end(body);
  });
}

async function main(): Promise<void> {
  const event = toEvent(JSON.parse(await readInput()));
  if (!event) return;
  const body = JSON.stringify(event);
  // allSettled: a server that cannot even be asked does not affect the others.
  await Promise.allSettled(pickServers(event, listServers()).map((server) => send(body, server)));
}

main().then(quit, quit);
