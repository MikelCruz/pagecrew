const CONTEXT = 2;

/** The lines that differ, marked with `-` and `+`, with a little of what surrounds them. */
export function diffLines(before: string, after: string): string {
  const a = before === "" ? [] : before.trimEnd().split(/\r?\n/);
  const b = after.trimEnd().split(/\r?\n/);
  // common[i][j]: length of the longest common subsequence of a from i and b from j.
  const common = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i]![j] = a[i] === b[j] ? common[i + 1]![j + 1]! + 1 : Math.max(common[i + 1]![j]!, common[i]![j + 1]!);
    }
  }
  const lines: string[] = [];
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push(`  ${a[i]}`);
      i++;
      j++;
    } else if (i < a.length && (j === b.length || common[i + 1]![j]! >= common[i]![j + 1]!)) {
      lines.push(`- ${a[i++]}`);
    } else {
      lines.push(`+ ${b[j++]}`);
    }
  }
  const near = (at: number) => lines.slice(Math.max(0, at - CONTEXT), at + CONTEXT + 1).some((l) => !l.startsWith("  "));
  return lines
    .map((line, at) => (near(at) ? line : "  ..."))
    .filter((line, at, all) => line !== "  ..." || all[at - 1] !== "  ...")
    .join("\n");
}
