import { isAbsolute, resolve } from "node:path";
import { isInside, realish } from "../plugin/filter";
import type { ServerEntry } from "../plugin/registry";
import type { HookEvent, HookKind, Tool } from "../shared/types";

const TOOLS: ReadonlySet<unknown> = new Set<Tool>(["Read", "Edit", "Write"]);
const TOOL_KINDS: ReadonlyMap<unknown, HookKind> = new Map([
  ["PreToolUse", "pre"],
  ["PostToolUse", "post"],
  ["PostToolUseFailure", "fail"],
]);
const STOP_KINDS: ReadonlyMap<unknown, HookKind> = new Map([
  ["SubagentStop", "agent-stop"],
  ["Stop", "session-stop"],
  ["SessionEnd", "session-end"],
]);

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

/**
 * Builds an event from what Claude Code gives to its hooks, or returns null if there is
 * nothing to show. Copies known fields one by one, so that no content gets through.
 */
export function toEvent(input: unknown): HookEvent | null {
  if (typeof input !== "object" || input === null) return null;
  const data = input as Record<string, unknown>;
  const { hook_event_name: name, session_id: sessionId, cwd } = data;

  const toolKind = TOOL_KINDS.get(name);
  const kind = toolKind ?? STOP_KINDS.get(name);
  if (!kind || !isText(sessionId) || !isText(cwd) || !isAbsolute(cwd)) return null;
  const event: HookEvent = { v: 1, kind, sessionId, cwd };

  if (toolKind) {
    if (!TOOLS.has(data.tool_name)) return null;
    const file = (data.tool_input as { file_path?: unknown } | null | undefined)?.file_path;
    if (!isText(file)) return null;
    event.tool = data.tool_name as Tool;
    event.file = resolve(cwd, file);
  }

  if (isText(data.agent_id)) event.agentId = data.agent_id;
  else if (kind === "agent-stop") return null;
  if (isText(data.agent_type)) event.agentType = data.agent_type;
  if (isText(data.tool_use_id)) event.toolUseId = data.tool_use_id;
  return event;
}

/**
 * The servers whose root contains the file or overlaps `cwd`. Each of them decides
 * later whether the file matters to its app.
 */
export function pickServers(e: HookEvent, all: ServerEntry[]): ServerEntry[] {
  if (all.length === 0) return [];
  // Registered roots are already real paths.
  const cwd = realish(e.cwd);
  const file = e.file === undefined ? undefined : realish(e.file);
  return all.filter(
    ({ root }) => isInside(root, cwd) || isInside(cwd, root) || (file !== undefined && isInside(root, file)),
  );
}
