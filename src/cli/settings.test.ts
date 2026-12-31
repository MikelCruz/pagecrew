import { describe, expect, it } from "vitest";
import {
  addHooks,
  assertOthersUntouched,
  commandFor,
  formatSettings,
  isOurCommand,
  parseSettings,
  removeHooks,
  SettingsError,
} from "./settings";

const HOOK = "/work/app/node_modules/pagecrew/dist/hook.js";
const OLD = "/old/place/pagecrew/dist/hook.js";
const TOOL_EVENTS = ["PreToolUse", "PostToolUse", "PostToolUseFailure"];
const STOP_EVENTS = ["SubagentStop", "Stop", "SessionEnd"];
const EVENTS = [...TOOL_EVENTS, ...STOP_EVENTS];

type Json = Record<string, any>;

const entry = (hookPath = HOOK) => ({ type: "command", command: commandFor(hookPath), async: true, timeout: 5 });
const theirs = (command: string, extra: Json = {}) => ({ type: "command", command, ...extra });
const add = (settings: unknown, hookPath = HOOK) => addHooks(settings, hookPath) as Json;
const remove = (settings: unknown) => removeHooks(settings) as Json;
const same = (a: unknown, b: unknown) => expect(JSON.stringify(a)).toBe(JSON.stringify(b));

/** Everything that is not ours, in order. */
function others(settings: Json): string {
  const copy = JSON.parse(JSON.stringify(settings));
  for (const event of EVENTS) {
    const groups = copy.hooks?.[event];
    if (!groups) continue;
    for (const group of groups) group.hooks = group.hooks.filter((h: Json) => !isOurCommand(h.command));
    copy.hooks[event] = groups.filter((g: Json) => g.hooks.length > 0);
    if (copy.hooks[event].length === 0) delete copy.hooks[event];
  }
  if (copy.hooks && Object.keys(copy.hooks).length === 0) delete copy.hooks;
  return JSON.stringify(copy);
}

/** init, init again, remove: nothing of theirs moves and the file comes back byte for byte. */
function roundTrip(settings: Json, indent: string | number = 2) {
  const text = JSON.stringify(settings, null, indent) + "\n";
  const parsed = parseSettings(text) as Json;
  const once = add(parsed);
  assertOthersUntouched(parsed, once);
  expect(others(once)).toBe(others(settings));
  for (const event of EVENTS) {
    const ours = once.hooks[event].flatMap((g: Json) => g.hooks).filter((h: Json) => isOurCommand(h.command));
    expect(ours).toEqual([entry()]);
  }
  const written = formatSettings(once, text);
  same(add(parseSettings(written)), once);
  const gone = remove(parseSettings(written));
  assertOthersUntouched(once, gone);
  expect(formatSettings(gone, written)).toBe(text);
  same(parsed, settings);
}

describe("addHooks", () => {
  it("adds our six hooks to empty settings", () => {
    const group = { hooks: [entry()] };
    expect(add({})).toEqual({
      hooks: Object.fromEntries(
        EVENTS.map((e) => [e, [TOOL_EVENTS.includes(e) ? { matcher: "Read|Edit|Write", ...group } : group]]),
      ),
    });
    expect(entry().command).toBe(`node "${HOOK}"`);
  });

  it("appends a group of its own after theirs, and does not modify the input", () => {
    const input = { hooks: { PreToolUse: [{ matcher: "Read|Edit|Write", hooks: [theirs("a"), theirs("b")] }] } };
    const before = JSON.stringify(input);
    const out = add(input);
    expect(out.hooks.PreToolUse).toEqual([input.hooks.PreToolUse[0], { matcher: "Read|Edit|Write", hooks: [entry()] }]);
    expect(JSON.stringify(input)).toBe(before);
  });

  it("is idempotent", () => {
    same(add(add({})), add({}));
  });

  it("replaces an old path in place", () => {
    const input = { hooks: { Stop: [{ hooks: [theirs("a"), entry(OLD), theirs("b")] }, { hooks: [theirs("c")] }] } };
    expect(add(input).hooks.Stop).toEqual([{ hooks: [theirs("a"), entry(), theirs("b")] }, { hooks: [theirs("c")] }]);
  });

  it("collapses duplicates and moves ours out of a wrong matcher", () => {
    const input = {
      hooks: {
        Stop: [{ hooks: [entry(OLD)] }, { hooks: [entry()] }],
        PreToolUse: [{ matcher: "Bash", hooks: [theirs("a"), entry()] }],
      },
    };
    const out = add(input);
    expect(out.hooks.Stop).toEqual([{ hooks: [entry()] }]);
    expect(out.hooks.PreToolUse).toEqual([
      { matcher: "Bash", hooks: [theirs("a")] },
      { matcher: "Read|Edit|Write", hooks: [entry()] },
    ]);
  });
});

describe("removeHooks", () => {
  it("undoes addHooks", () => {
    for (const x of [{}, { model: "x" }, { hooks: { Stop: [{ hooks: [theirs("a")] }] } }]) same(remove(add(x)), x);
  });

  it("keeps hooks added after init", () => {
    const installed = add({});
    installed.hooks.Stop.push({ hooks: [theirs("later")] });
    installed.hooks.PreToolUse[0].hooks.push(theirs("moved in"));
    expect(remove(installed)).toEqual({
      hooks: {
        PreToolUse: [{ matcher: "Read|Edit|Write", hooks: [theirs("moved in")] }],
        Stop: [{ hooks: [theirs("later")] }],
      },
    });
  });

  it("takes only ours from a group the user moved it into", () => {
    const input = { hooks: { PostToolUse: [{ matcher: "Write", hooks: [theirs("fmt"), entry(), theirs("lint")] }] } };
    expect(remove(input)).toEqual({ hooks: { PostToolUse: [{ matcher: "Write", hooks: [theirs("fmt"), theirs("lint")] }] } });
  });

  it("leaves containers that were already empty", () => {
    const x = { hooks: { Stop: [], PreToolUse: [{ matcher: "Bash", hooks: [] }] } };
    same(remove(x), x);
    same(remove({ hooks: {} }), { hooks: {} });
  });

  it("leaves events we do not use as they are", () => {
    const x = { hooks: { Notification: "anything", UserPromptSubmit: [{ hooks: [entry()] }] } };
    same(remove(x), x);
    expect(add(x).hooks.UserPromptSubmit).toEqual(x.hooks.UserPromptSubmit);
  });
});

describe("fields the user added", () => {
  const group = (matcher: string) => ({ matcher, description: "mine", hooks: [entry()] });

  it("keeps a group that has fields of its own", () => {
    const input = { hooks: { PreToolUse: [group("Read|Edit|Write")] } };
    expect(remove(input)).toEqual({ hooks: { PreToolUse: [{ ...group("Read|Edit|Write"), hooks: [] }] } });
    const wrong = { hooks: { PreToolUse: [group("Bash")] } };
    const out = add(wrong);
    expect(out.hooks.PreToolUse[0]).toEqual({ ...group("Bash"), hooks: [] });
    assertOthersUntouched(wrong, out);
    assertOthersUntouched(input, remove(input));
    expect(() => assertOthersUntouched(input, {})).toThrow(SettingsError);
  });

  it("keeps them on our entry, in place or moved", () => {
    const mine = { ...entry(OLD), statusMessage: "mine" };
    for (const hooks of [{ Stop: [{ hooks: [mine] }] }, { Stop: [{ matcher: "Bash", hooks: [mine] }] }]) {
      expect(add({ hooks }).hooks.Stop.at(-1).hooks).toEqual([{ ...entry(), statusMessage: "mine" }]);
    }
  });

  it("refuses to merge two of ours that disagree", () => {
    const hooks = { Stop: [{ hooks: [{ ...entry(), note: 1 }, { ...entry(), note: 2 }] }] };
    expect(() => add({ hooks })).toThrow(SettingsError);
  });
});

describe("what is ours", () => {
  it("is exactly the command we write", () => {
    expect(isOurCommand(`node "${HOOK}"`)).toBe(true);
    expect(isOurCommand(commandFor('/a b/é/$x/`y`/"z"/back\\slash/pagecrew/dist/hook.js'))).toBe(true);
    for (const command of [
      `sh -c 'node "${HOOK}"'`,
      `node "${HOOK}" && say done`,
      `node "${HOOK}"; node "${HOOK}"`,
      `node ${HOOK}`,
      `echo /pagecrew/dist/hook.js`,
      `node "$CLAUDE_PROJECT_DIR/node_modules/pagecrew/dist/hook.js"`,
      `node "/x/$(rm -rf y)/pagecrew/dist/hook.js"`,
      `node "/x/mypagecrew/dist/hook.js"`,
      `node "/x/a.js" "/pagecrew/dist/hook.js"`,
      undefined,
    ]) {
      expect(isOurCommand(command), String(command)).toBe(false);
    }
  });

  it("never writes a command that remove would not recognise", () => {
    expect(() => commandFor("/src/pagecrew-fork/dist/hook.js")).toThrow(SettingsError);
    expect(() => commandFor("pagecrew/dist/hook.js")).toThrow(SettingsError);
  });
});

describe("unexpected shapes", () => {
  const bad: unknown[] = [
    null,
    [],
    "x",
    { hooks: null },
    { hooks: [] },
    { hooks: { Stop: {} } },
    { hooks: { Stop: null } },
    { hooks: { Stop: ["x"] } },
    { hooks: { Stop: [{}] } },
    { hooks: { Stop: [{ hooks: {} }] } },
    { hooks: { Stop: [{ hooks: ["x"] }] } },
    { hooks: { PreToolUse: [{ matcher: 1, hooks: [] }] } },
  ];
  it.each(bad.map((b) => [JSON.stringify(b), b]))("refuses %s", (_, settings) => {
    expect(() => add(settings)).toThrow(SettingsError);
    expect(() => remove(settings)).toThrow(SettingsError);
  });
});

describe("assertOthersUntouched", () => {
  const before = { a: 1, b: 2, hooks: { Stop: [{ hooks: [theirs("a"), theirs("b")] }] } };
  it.each([
    ["a lost hook", { a: 1, b: 2, hooks: { Stop: [{ hooks: [theirs("a")] }] } }],
    ["reordered hooks", { a: 1, b: 2, hooks: { Stop: [{ hooks: [theirs("b"), theirs("a")] }] } }],
    ["reordered keys", { b: 2, a: 1, hooks: before.hooks }],
    ["no hooks", { a: 1, b: 2 }],
  ])("throws on %s", (_, after) => {
    expect(() => assertOthersUntouched(before, after)).toThrow(SettingsError);
  });
});

describe("parseSettings", () => {
  it.each([
    ["an empty file", ""],
    ["a comment", '{\n// hi\n"a": 1\n}'],
    ["a trailing comma", '{"a": 1,}'],
    ["a byte order mark", "\uFEFF{}"],
    ["two equal keys", '{"hooks": {"PreToolUse": [], "PreToolUse": []}}'],
    ["keys that would move", '{"b": 1, "2": 2}'],
    ["a big number", '{"n": 12345678901234567890}'],
  ])("refuses %s", (_, text) => {
    expect(() => parseSettings(text)).toThrow(SettingsError);
  });

  it("accepts any spacing and any way of writing a string", () => {
    expect(parseSettings('{ "a\\u0041" :\t[1,true ,null,"\\/ \\" é", -2.5]}\r\n')).toEqual({
      aA: [1, true, null, '/ " é', -2.5],
    });
  });

  it("keeps a __proto__ key", () => {
    const text = '{\n  "__proto__": {\n    "x": 1\n  },\n  "hooks": {\n    "__proto__": []\n  }\n}\n';
    const out = formatSettings(remove(add(parseSettings(text))), text);
    expect(out).toBe(text);
  });
});

describe("formatSettings", () => {
  it("keeps indentation, line endings and the final newline", () => {
    expect(formatSettings({ a: [1] }, '{\r\n\t"a": []\r\n}\r\n')).toBe('{\r\n\t"a": [\r\n\t\t1\r\n\t]\r\n}\r\n');
    expect(formatSettings({ a: 1 }, '{\n    "a": 0\n}')).toBe('{\n    "a": 1\n}');
    expect(formatSettings({ a: 1 }, '{"a":0}')).toBe('{"a":1}');
    expect(formatSettings({ a: 1 }, "{}\n")).toBe('{\n  "a": 1\n}\n');
    expect(formatSettings({ a: 1 }, null)).toBe('{\n  "a": 1\n}\n');
  });
});

describe("settings with other people's hooks", () => {
  const all = (build: (event: string) => unknown) => Object.fromEntries(EVENTS.map((e) => [e, build(e)]));
  const matched = { matcher: "Read|Edit|Write", hooks: [theirs("a", { timeout: 30, x: { y: [] } }), theirs("b")] };
  const table: [string, Json][] = [
    ["only permissions", { permissions: { allow: ["Bash(ls:*)"], deny: [] }, env: {} }],
    ["every event, same matcher", { hooks: all(() => [matched]) }],
    [
      "several groups, unknown fields and other events",
      {
        $schema: "https://example.test/s.json",
        hooks: {
          UserPromptSubmit: [{ hooks: [theirs("p")] }],
          ...all((e) => [
            { matcher: "*", note: "mine", hooks: [theirs(`x-${e}`), { type: "prompt", prompt: "ok?" }] },
            { hooks: [theirs(`node "/x/other/dist/hook.js"`)] },
            { matcher: "Bash", hooks: [] },
          ]),
          PreCompact: [],
        },
        model: "m",
      },
    ],
    [
      "commands that only mention ours",
      { hooks: all(() => [{ hooks: [theirs(`sh wrap.sh "${HOOK}"`), theirs(`node "${HOOK}" || true`)] }]) },
    ],
  ];
  it.each(table)("%s", (_, settings) => {
    roundTrip(settings);
    roundTrip(settings, "\t");
    roundTrip(settings, 4);
  });

  it("survives a few hundred generated settings", () => {
    let seed = 20261231;
    const next = (n: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed >>> 16) % n;
    };
    const many = <T>(min: number, max: number, make: (i: number) => T) =>
      Array.from({ length: min + next(max - min + 1) }, (_, i) => make(i));
    const hook = (i: number) =>
      theirs(["a", "b", `echo "${HOOK}"`, "node x.js"][next(4)], next(2) ? { timeout: i, async: !!next(2) } : {});
    const group = () => ({
      ...(next(3) ? { matcher: ["Read|Edit|Write", "Bash", "*", ""][next(4)] } : {}),
      hooks: many(1, 3, hook),
      ...(next(4) ? {} : { extra: [next(9), null, "é $"] }),
    });
    for (let round = 0; round < 300; round++) {
      const events = [...EVENTS, "Notification", "UserPromptSubmit"].filter(() => next(2));
      if (next(2)) events.reverse();
      const hooks = Object.fromEntries(events.map((e) => [e, many(1, 3, group)]));
      roundTrip({
        ...(next(2) ? { permissions: { allow: many(0, 3, (i) => `r${i}`) } } : {}),
        ...(events.length ? { hooks } : {}),
        ...(next(2) ? { model: "m" } : {}),
      });
    }
  });
});
