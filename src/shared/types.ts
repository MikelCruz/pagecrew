export type Tool = "Read" | "Edit" | "Write";

export type HookKind = "pre" | "post" | "fail" | "agent-stop" | "session-stop" | "session-end";

export interface HookEvent {
  v: 1;
  kind: HookKind;
  sessionId: string;
  cwd: string;
  tool?: Tool;
  file?: string;
  agentId?: string;
  agentType?: string;
  toolUseId?: string;
}

export interface AgentView {
  id: string;
  name: string;
  type: string;
  color: number; // 0..5
  action: "read" | "edit";
  phase: "active" | "done";
  file: string; // relative to the Vite root, with "/"
  seq: number; // grows with every accepted event
}
