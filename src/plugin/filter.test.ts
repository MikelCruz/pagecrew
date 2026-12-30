import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isInside, isRelevant, pagePath, realish } from "./filter";

let base: string;
let root: string;

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), "pagecrew-filter-")));
  root = join(base, "app");
  mkdirSync(join(root, "src"), { recursive: true });
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

const never = () => false;

describe("isInside", () => {
  it.each([
    ["/a/app", "/a/app", true],
    ["/a/app", "/a/app/src/x.ts", true],
    ["/a/app/", "/a/app/src", true],
    ["/a/app", "/a/app/..hidden/x.ts", true],
    ["/a/app", "/a/app-2/x.ts", false],
    ["/a/app", "/a", false],
    ["/a/app", "/a/app/../other/x.ts", false],
    ["/", "/anything/x.ts", true],
    ["/", "/", true],
  ])("%s contains %s: %s", (parent, path, expected) => {
    expect(isInside(parent, path)).toBe(expected);
  });
});

describe("realish", () => {
  it("resolves a link to an existing file", () => {
    writeFileSync(join(root, "src/A.tsx"), "");
    symlinkSync(root, join(base, "link"));
    expect(realish(join(base, "link/src/A.tsx"))).toBe(join(root, "src/A.tsx"));
  });

  it("resolves the existing ancestor and keeps the missing part as given", () => {
    symlinkSync(root, join(base, "link"));
    expect(realish(join(base, "link/src/new dir/Ñandú.tsx"))).toBe(join(root, "src/new dir/Ñandú.tsx"));
  });

  it("agrees with the native realpath on accents and case", () => {
    const stored = join(root, "src/Canción".normalize("NFD"));
    mkdirSync(stored);
    for (const spelling of [join(root, "src/Canción".normalize("NFC")), join(root, "SRC")]) {
      let expected = spelling; // case-sensitive file systems: a different, missing path
      try {
        expected = realpathSync.native(spelling);
      } catch {}
      expect(realish(join(spelling, "New.tsx"))).toBe(join(expected, "New.tsx"));
    }
  });

  it("does not throw on link loops, files used as folders or null bytes", () => {
    symlinkSync(join(base, "loop"), join(base, "loop"));
    writeFileSync(join(root, "file"), "");
    expect(realish(join(base, "loop/x.ts"))).toBe(join(base, "loop/x.ts"));
    expect(realish(join(root, "file/x.ts"))).toBe(join(root, "file/x.ts"));
    expect(realish(`${root}/a\0b.ts`)).toBe(`${root}/a\0b.ts`);
  });
});

describe("isRelevant", () => {
  it("accepts anything in the module graph, even outside the root", () => {
    const outside = join(base, "packages/ui/Button.tsx");
    expect(isRelevant(outside, root, (file) => file === outside)).toBe(true);
    expect(isRelevant(join(root, "package.json"), root, () => true)).toBe(true);
  });

  it("asks the graph for the real path", () => {
    mkdirSync(join(base, "ui"));
    symlinkSync(join(base, "ui"), join(root, "linked"));
    const asked: string[] = [];
    isRelevant(join(root, "linked/New.tsx"), root, (file) => asked.push(file) > 0);
    expect(asked).toEqual([join(base, "ui/New.tsx")]);
  });

  it.each([
    "src/New.tsx",
    "src/a.js",
    "src/a.jsx",
    "src/a.ts",
    "src/a.css",
    "src/a.scss",
    "src/a.sass",
    "src/a.less",
    "src/my page/Canción.tsx",
    "src/config.ts",
    "src/test.tsx",
    "src/distance/a.ts",
  ])("accepts %s below the root before it is loaded", (file) => {
    expect(isRelevant(join(root, file), root, never)).toBe(true);
  });

  it.each([
    "package.json",
    "README.md",
    ".env",
    ".eslintrc.js",
    ".storybook/preview.tsx",
    "vite.config.ts",
    "src/tailwind.config.js",
    "src/a.test.tsx",
    "src/a.spec.ts",
    "src/__tests__/a.tsx",
    "node_modules/x/a.js",
    "packages/x/node_modules/y/a.js",
    "dist/a.js",
    "src/logo.svg",
    "src/noextension",
  ])("ignores %s", (file) => {
    expect(isRelevant(join(root, file), root, never)).toBe(false);
  });

  it("ignores code outside the root that is not loaded", () => {
    expect(isRelevant(join(base, "other/a.tsx"), root, never)).toBe(false);
    expect(isRelevant(join(base, "app-2/a.tsx"), root, never)).toBe(false);
  });

  it("does not count folder names above the root", () => {
    for (const above of ["dist", "node_modules", "__tests__", ".worktrees"]) {
      const nested = join(base, above, "app");
      expect(isRelevant(join(nested, "src/a.tsx"), nested, never)).toBe(true);
    }
  });

  it("gives the same answer through a link on either side", () => {
    const link = join(base, "my línk");
    symlinkSync(root, link);
    expect(isRelevant(join(link, "src/New.tsx"), root, never)).toBe(true);
    expect(isRelevant(join(root, "src/New.tsx"), link, never)).toBe(true);
    expect(isRelevant(join(link, "dist/a.js"), root, never)).toBe(false);
  });
});

describe("pagePath", () => {
  it("is relative to the root", () => {
    expect(pagePath("/a/app", "/a/app/src/x.ts")).toBe("src/x.ts");
    expect(pagePath("/a/app", "/a/ui/x.ts")).toBe("../ui/x.ts");
    expect(pagePath("C:\\a\\app", "C:\\a\\ui\\x.ts", win32)).toBe("../ui/x.ts");
  });

  it("does not exist on another drive, rather than being absolute", () => {
    expect(pagePath("C:\\a\\app", "D:\\ui\\x.ts", win32)).toBeNull();
  });
});
