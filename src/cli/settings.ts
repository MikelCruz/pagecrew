/**
 * Adds and removes our hooks in Claude Code settings. The file belongs to the user and
 * other tools depend on it: whatever is not ours stays as it is and in its order, and
 * anything that cannot be guaranteed is refused.
 */
export class SettingsError extends Error {}

type Obj = Record<string, unknown>;
type Group = Obj & { matcher?: string; hooks: Obj[] };
type Settings = Obj & { hooks?: Obj };

const MATCHER = "Read|Edit|Write";
const EVENTS: ReadonlyMap<string, string | undefined> = new Map([
  ["PreToolUse", MATCHER],
  ["PostToolUse", MATCHER],
  ["PostToolUseFailure", MATCHER],
  ["SubagentStop", undefined],
  ["Stop", undefined],
  ["SessionEnd", undefined],
]);

const MARK = "/pagecrew/dist/hook.js";
// The whole command, with the path as `commandFor` escapes it: nothing before or after,
// and nothing the shell would expand.
const OURS = /^node "(?=\/)(?:[^"\\$`]|\\["\\$`])*\/pagecrew\/dist\/hook\.js"$/;

export const isOurCommand = (command: unknown): boolean => typeof command === "string" && OURS.test(command);

export function commandFor(hookPath: string): string {
  const command = `node "${hookPath.replace(/["\\$`]/g, "\\$&")}"`;
  if (!isOurCommand(command)) {
    throw new SettingsError(`${hookPath} is not a path to ${MARK.slice(1)}, so \`remove\` would not find it.`);
  }
  return command;
}

const isObject = (value: unknown): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);
const isOurEntry = (entry: Obj) => entry.type === "command" && isOurCommand(entry.command);
const hasOurs = (group: Group) => group.hooks.some(isOurEntry);
// JSON and not spread or assignment, which can lose a `__proto__` key.
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const isGroup = (value: unknown): value is Group =>
  isObject(value) &&
  (value.matcher === undefined || typeof value.matcher === "string") &&
  Array.isArray(value.hooks) &&
  value.hooks.every(isObject);

/** A copy of the settings, once `hooks` and our events have a shape we understand. */
function checked(input: unknown): Settings {
  if (!isObject(input)) throw new SettingsError("The settings are not a JSON object.");
  const settings = clone(input);
  if (!Object.hasOwn(settings, "hooks")) return settings as Settings;
  const { hooks } = settings;
  if (!isObject(hooks)) throw new SettingsError("`hooks` is not an object.");
  for (const event of EVENTS.keys()) {
    if (!Object.hasOwn(hooks, event)) continue;
    const groups = hooks[event];
    if (!Array.isArray(groups) || !groups.every(isGroup)) {
      throw new SettingsError(`\`hooks.${event}\` is not a list of hook groups.`);
    }
  }
  return settings as Settings;
}

const groupsOf = (hooks: Obj, event: string): Group[] => (Object.hasOwn(hooks, event) ? (hooks[event] as Group[]) : []);

const OUR_FIELDS: ReadonlySet<string> = new Set(["type", "command", "async", "timeout"]);
const addedFields = (entry: Obj) => Object.keys(entry).filter((key) => !OUR_FIELDS.has(key));
/** Whether the user wrote something on the group, which would go with it. */
const hasOwnFields = (group: Group) => Object.keys(group).some((key) => key !== "matcher" && key !== "hooks");

/** The entry to write, with the fields the user added to the ones it replaces. */
function merged(olds: Obj[], entry: Obj): Obj {
  const added = new Map<string, unknown>();
  for (const old of olds) {
    for (const key of addedFields(old)) {
      if (added.has(key) && JSON.stringify(added.get(key)) !== JSON.stringify(old[key])) {
        throw new SettingsError(`Two of pagecrew's hooks have a different \`${key}\`: leave only one of them.`);
      }
      added.set(key, old[key]);
    }
  }
  // fromEntries, like JSON, keeps a `__proto__` key.
  return Object.fromEntries([...olds.flatMap(Object.entries), ...Object.entries(entry)]);
}

/** Takes our entries out, and only the groups that this leaves empty and unmarked. */
const withoutOurs = (groups: Group[]): Group[] =>
  groups.flatMap((group) => {
    if (!hasOurs(group)) return [group];
    const hooks = group.hooks.filter((entry) => !isOurEntry(entry));
    return hooks.length > 0 || hasOwnFields(group) ? [{ ...group, hooks }] : [];
  });

export function addHooks(input: unknown, hookPath: string): object {
  const settings = checked(input);
  const command = commandFor(hookPath);
  const hooks = (settings.hooks ??= {});
  for (const [event, matcher] of EVENTS) {
    const groups = groupsOf(hooks, event);
    const olds = groups.flatMap((group) => group.hooks.filter(isOurEntry));
    const entry = merged(olds, { type: "command", command, async: true, timeout: 5 });
    const found = groups.flatMap((group) => group.hooks.filter(isOurEntry).map(() => group));
    const only = found.length === 1 ? found[0] : undefined;
    if (only && only.matcher === matcher) {
      only.hooks[only.hooks.findIndex(isOurEntry)] = entry;
      continue;
    }
    const own: Group = matcher === undefined ? { hooks: [entry] } : { matcher, hooks: [entry] };
    hooks[event] = [...withoutOurs(groups), own];
  }
  return settings;
}

export function removeHooks(input: unknown): object {
  const settings = checked(input);
  const { hooks } = settings;
  if (!hooks) return settings;
  let removed = false;
  for (const event of EVENTS.keys()) {
    const groups = groupsOf(hooks, event);
    if (!groups.some(hasOurs)) continue;
    removed = true;
    const kept = withoutOurs(groups);
    if (kept.length > 0) hooks[event] = kept;
    else delete hooks[event];
  }
  if (removed && Object.keys(hooks).length === 0) delete settings.hooks;
  return settings;
}

/**
 * Everything that is not ours, as text. Written apart from the code that changes the
 * settings, so that a mistake there does not repeat itself here.
 */
function foreign(input: unknown): string {
  const settings = checked(input);
  const { hooks } = settings;
  if (hooks) {
    for (const event of EVENTS.keys()) {
      if (!Object.hasOwn(hooks, event)) continue;
      const kept: Group[] = [];
      for (const group of hooks[event] as Group[]) {
        const others = group.hooks.filter((entry) => !isOurEntry(entry));
        const marked = Object.keys(group).some((key) => !["matcher", "hooks"].includes(key));
        if (others.length > 0 || group.hooks.length === 0 || marked) kept.push({ ...group, hooks: others });
      }
      if (kept.length > 0) hooks[event] = kept;
      else delete hooks[event];
    }
    if (Object.keys(hooks).length === 0) delete settings.hooks;
  }
  return JSON.stringify(settings);
}

export function assertOthersUntouched(before: unknown, after: unknown): void {
  if (foreign(before) !== foreign(after)) {
    throw new SettingsError("This change would touch settings that are not pagecrew's. Please report it.");
  }
}

/** The commands that name our hook but are not ours to remove. */
export function mentions(input: unknown): string[] {
  const { hooks } = checked(input);
  const found: string[] = [];
  const walk = (value: unknown, ourEvent: boolean): void => {
    if (typeof value !== "object" || value === null) return;
    const { command } = value as Obj;
    if (typeof command === "string" && command.includes(MARK) && !(ourEvent && isOurEntry(value as Obj))) {
      found.push(command);
    }
    for (const child of Object.values(value)) walk(child, ourEvent);
  };
  for (const [event, value] of Object.entries(hooks ?? {})) walk(value, EVENTS.has(event));
  return found;
}

export interface OurHook {
  event: string;
  command: string;
  /** Fields of the entry that pagecrew did not write. */
  added: string[];
}

/** Our entries in the events we use. */
export function ourHooks(input: unknown): OurHook[] {
  const { hooks } = checked(input);
  if (!hooks) return [];
  return [...EVENTS.keys()].flatMap((event) =>
    groupsOf(hooks, event).flatMap((group) =>
      group.hooks
        .filter(isOurEntry)
        .map((entry) => ({ event, command: entry.command as string, added: addedFields(entry) })),
    ),
  );
}

/** Strings by their value, everything else as written. */
const tokens = (json: string): string =>
  (json.match(/"(?:[^"\\]+|\\.)*"|[{}[\]:,]|[^\s{}[\]:,"]+/g) ?? [])
    .map((token) => (token.startsWith('"') ? JSON.stringify(JSON.parse(token)) : token))
    .join("\n");

export function parseSettings(text: string): unknown {
  let settings: unknown;
  try {
    settings = JSON.parse(text);
  } catch (error) {
    throw new SettingsError(`It is not valid JSON: ${(error as Error).message}`);
  }
  // Parsing drops all but the last of two equal keys, moves keys that look like numbers
  // and rounds big numbers. Writing that back would lose what the user has.
  if (tokens(text) !== tokens(JSON.stringify(settings))) {
    throw new SettingsError(
      "Rewriting it would change what it says: look for a repeated key, a key that is a number, or a number " +
        "written like 1.0, 1e3 or with very many digits.",
    );
  }
  return settings;
}

/** With the indentation, line endings and final newline of the text it replaces. */
export function formatSettings(settings: unknown, previous: string | null): string {
  if (previous === null) return `${JSON.stringify(settings, null, 2)}\n`;
  const trimmed = previous.trim();
  const oneLine = !trimmed.includes("\n") && !/^\{\s*\}$/.test(trimmed);
  const indent = /\n([ \t]+)\S/.exec(trimmed)?.[1] ?? (oneLine ? "" : 2);
  const eol = previous.includes("\r\n") ? "\r\n" : "\n";
  const json = JSON.stringify(settings, null, indent).replaceAll("\n", eol);
  return previous.endsWith("\n") ? json + eol : json;
}
