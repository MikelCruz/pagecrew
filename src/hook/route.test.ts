import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseEvent } from "../plugin/receiver";
import type { ServerEntry } from "../plugin/registry";
import type { HookEvent } from "../shared/types";
import { pickServers, toEvent } from "./route";

const input = (over: Record<string, unknown> = {}) => ({
  hook_event_name: "PreToolUse",
  session_id: "s1",
  cwd: "/a/app",
  tool_name: "Edit",
  tool_input: { file_path: "/a/app/src/Card.tsx" },
  tool_use_id: "t1",
  ...over,
});

describe("toEvent", () => {
  it.each([
    ["PreToolUse", "pre"],
    ["PostToolUse", "post"],
    ["PostToolUseFailure", "fail"],
  ])("turns %s into %s", (name, kind) => {
    const event = toEvent(input({ hook_event_name: name, agent_id: "a1", agent_type: "Explore" }));
    expect(event).toEqual({
      v: 1,
      kind,
      sessionId: "s1",
      cwd: "/a/app",
      tool: "Edit",
      file: "/a/app/src/Card.tsx",
      agentId: "a1",
      agentType: "Explore",
      toolUseId: "t1",
    });
    expect(parseEvent(event)).toEqual(event);
  });

  it.each([
    ["SubagentStop", "agent-stop"],
    ["Stop", "session-stop"],
    ["SessionEnd", "session-end"],
  ])("turns %s into %s, without tool or file", (name, kind) => {
    const event = toEvent(input({ hook_event_name: name, agent_id: "a1", tool_use_id: undefined }));
    expect(event).toEqual({ v: 1, kind, sessionId: "s1", cwd: "/a/app", agentId: "a1" });
    expect(parseEvent(event)).toEqual(event);
  });

  it.each(["Read", "Edit", "Write"])("accepts %s", (tool) => {
    expect(toEvent(input({ tool_name: tool }))?.tool).toBe(tool);
  });

  it("passes on nothing but the fields of the event", () => {
    const event = toEvent(
      input({
        transcript_path: "/secret/transcript",
        tool_input: { file_path: "/a/app/x.ts", old_string: "secret", new_string: "secret", content: "secret" },
        tool_response: { content: "secret" },
        permission_mode: "secret",
      }),
    );
    expect(event).not.toBeNull();
    expect(JSON.stringify(event)).not.toMatch(/secret|transcript|_string|content/);
  });

  it("resolves a relative path against cwd", () => {
    expect(toEvent(input({ tool_input: { file_path: "../lib/x.ts" } }))?.file).toBe("/a/lib/x.ts");
  });

  it("leaves out optional fields that are empty or not text", () => {
    const event = toEvent(input({ agent_id: "", agent_type: null, tool_use_id: 7 }));
    expect(Object.keys(event ?? {}).sort()).toEqual(["cwd", "file", "kind", "sessionId", "tool", "v"]);
  });

  it.each([
    ["Bash", input({ tool_name: "Bash", tool_input: { command: "ls" } })],
    ["another tool with a path", input({ tool_name: "NotebookEdit" })],
    ["an unknown event", input({ hook_event_name: "UserPromptSubmit" })],
    ["an event named like an object member", input({ hook_event_name: "constructor" })],
    ["no event name", input({ hook_event_name: undefined })],
    ["no session", input({ session_id: undefined })],
    ["an empty session", input({ session_id: "" })],
    ["no cwd", input({ cwd: undefined })],
    ["a relative cwd", input({ cwd: "app" })],
    ["no tool input", input({ tool_input: undefined })],
    ["a null tool input", input({ tool_input: null })],
    ["no file path", input({ tool_input: {} })],
    ["an empty file path", input({ tool_input: { file_path: "" } })],
    ["a file path that is not text", input({ tool_input: { file_path: ["/a"] } })],
    ["SubagentStop without agent_id", input({ hook_event_name: "SubagentStop" })],
    ["undefined", undefined],
    ["null", null],
    ["text", "PreToolUse"],
    ["a number", 1],
    ["an array", [input()]],
    ["an empty object", {}],
  ])("returns null for %s", (_name, value) => {
    expect(toEvent(value)).toBeNull();
  });
});

describe("pickServers", () => {
  const server = (root: string, port = 4000): ServerEntry => ({ v: 1, root, port, pid: 1, token: "t" });
  const event = (cwd: string, file?: string): HookEvent => ({
    v: 1,
    kind: file ? "pre" : "session-stop",
    sessionId: "s1",
    cwd,
    ...(file && { tool: "Read", file }),
  });
  const roots = (e: HookEvent, ...all: string[]) => pickServers(e, all.map((root) => server(root))).map((s) => s.root);

  it("picks the server whose root contains the file", () => {
    expect(roots(event("/elsewhere", "/a/app/src/x.ts"), "/a/app")).toEqual(["/a/app"]);
  });

  it("picks a server whose root overlaps cwd, in either direction, wherever the file is", () => {
    expect(roots(event("/a", "/lib/x.ts"), "/a/app")).toEqual(["/a/app"]);
    expect(roots(event("/a/app/src", "/lib/x.ts"), "/a/app")).toEqual(["/a/app"]);
    expect(roots(event("/a/app", "/lib/x.ts"), "/a/app")).toEqual(["/a/app"]);
  });

  it("does not mix two projects", () => {
    expect(roots(event("/a/one", "/a/one/x.ts"), "/a/one", "/a/two")).toEqual(["/a/one"]);
    expect(roots(event("/a/two", "/a/two/x.ts"), "/a/one", "/a/two")).toEqual(["/a/two"]);
    expect(roots(event("/b", "/b/x.ts"), "/a/one", "/a/two")).toEqual([]);
  });

  it("does not take a similar name for a folder that contains it", () => {
    expect(roots(event("/a/app-2", "/a/app-2/x"), "/a/app")).toEqual([]);
    expect(roots(event("/a/app", "/a/app/x"), "/a/app-2")).toEqual([]);
  });

  it("picks every server that matches", () => {
    const all = [server("/a/app", 1), server("/a/app", 2), server("/b", 3)];
    expect(pickServers(event("/a/app", "/a/app/x.ts"), all).map((s) => s.port)).toEqual([1, 2]);
  });

  it("routes events without a file by cwd alone", () => {
    expect(roots(event("/a/app/src"), "/a/app", "/b")).toEqual(["/a/app"]);
  });

  describe("with links", () => {
    let base: string;

    beforeEach(() => {
      base = realpathSync.native(mkdtempSync(join(tmpdir(), "pagecrew-route-")));
      mkdirSync(join(base, "app/src"), { recursive: true });
      writeFileSync(join(base, "app/src/x.ts"), "");
      symlinkSync(join(base, "app"), join(base, "link"));
    });

    afterEach(() => rmSync(base, { recursive: true, force: true }));

    it("follows those of the file, even if it does not exist yet", () => {
      const root = join(base, "app");
      expect(roots(event("/elsewhere", join(base, "link/src/x.ts")), root)).toEqual([root]);
      expect(roots(event("/elsewhere", join(base, "link/new/y.ts")), root)).toEqual([root]);
    });

    it("follows those of cwd", () => {
      const root = join(base, "app");
      expect(roots(event(join(base, "link/src")), root)).toEqual([root]);
      expect(roots(event(join(base, "link")), join(root, "src"))).toEqual([join(root, "src")]);
    });
  });
});
