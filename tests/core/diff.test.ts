import { describe, expect, it } from "vitest";
import { parseUnifiedDiff } from "@/core/diff";

const TWO_FILES = `diff --git a/src/a.ts b/src/a.ts
index 111..222 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,3 +1,4 @@
 const x = 1;
-const y = 2;
+const y = 3;
+const z = 4;
 export { x };
diff --git a/src/b.ts b/src/b.ts
--- a/src/b.ts
+++ b/src/b.ts
@@ -10,2 +10,2 @@ function f() {
-  return 1;
+  return 2;
 }
\\ No newline at end of file
`;

describe("parseUnifiedDiff", () => {
  it("splits files and strips the a/ b/ prefixes", () => {
    const files = parseUnifiedDiff(TWO_FILES);
    expect(files.map((f) => f.path)).toEqual(["src/a.ts", "src/b.ts"]);
  });

  it("numbers lines from the hunk header", () => {
    const [a] = parseUnifiedDiff(TWO_FILES);
    expect(a!.lines).toEqual([
      { kind: "hunk", text: "@@ -1,3 +1,4 @@", oldNo: null, newNo: null },
      { kind: "ctx", text: "const x = 1;", oldNo: 1, newNo: 1 },
      { kind: "del", text: "const y = 2;", oldNo: 2, newNo: null },
      { kind: "add", text: "const y = 3;", oldNo: null, newNo: 2 },
      { kind: "add", text: "const z = 4;", oldNo: null, newNo: 3 },
      { kind: "ctx", text: "export { x };", oldNo: 3, newNo: 4 },
    ]);
  });

  it("starts numbering at the hunk offset and ignores the no-newline marker", () => {
    const [, b] = parseUnifiedDiff(TWO_FILES);
    expect(b!.lines.map((l) => [l.kind, l.oldNo, l.newNo])).toEqual([
      ["hunk", null, null],
      ["del", 10, null],
      ["add", null, 10],
      ["ctx", 11, 11],
    ]);
  });

  it("returns no files for an empty diff", () => {
    expect(parseUnifiedDiff("")).toEqual([]);
  });
});
