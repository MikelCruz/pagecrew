#!/usr/bin/env node
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { isYes, run } from "./run";

/** End of input and Ctrl-C count as a no. */
function confirm(question: string): Promise<boolean> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    prompt.once("close", () => resolve(false));
    prompt.question(question, (answer) => {
      resolve(isYes(answer));
      prompt.close();
    });
  });
}

process.exitCode = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  hookPath: fileURLToPath(new URL("./hook.js", import.meta.url)),
  isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  out: (text) => console.log(text),
  err: (text) => console.error(text),
  confirm,
});
