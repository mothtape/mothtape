export type DiffLineKind = "hunk" | "add" | "del" | "ctx";

export type DiffLine = {
  kind: DiffLineKind;
  text: string;
  /** Line number on the old side, or null for added lines and hunk headers. */
  oldNo: number | null;
  /** Line number on the new side, or null for deleted lines and hunk headers. */
  newNo: number | null;
};

export type DiffFile = {
  path: string;
  lines: DiffLine[];
};

const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

function stripPrefix(path: string): string {
  return path.replace(/^[ab]\//, "");
}

/** Parses a unified diff (as produced by `git diff`) into files with numbered lines. */
export function parseUnifiedDiff(text: string): DiffFile[] {
  const files: DiffFile[] = [];
  let current: DiffFile | null = null;
  let oldNo = 0;
  let newNo = 0;
  let inHunk = false;

  for (const raw of text.split(/\r?\n/)) {
    if (raw.startsWith("diff --git ")) {
      current = null;
      inHunk = false;
      continue;
    }
    if (raw.startsWith("+++ ")) {
      current = { path: stripPrefix(raw.slice(4).trim()), lines: [] };
      files.push(current);
      inHunk = false;
      continue;
    }
    if (raw.startsWith("--- ") && !inHunk) continue;
    if (!current) continue;

    const header = HUNK_HEADER.exec(raw);
    if (header) {
      oldNo = Number(header[1]);
      newNo = Number(header[2]);
      inHunk = true;
      current.lines.push({ kind: "hunk", text: header[0], oldNo: null, newNo: null });
      continue;
    }
    if (!inHunk || raw.startsWith("\\")) continue;

    const marker = raw[0];
    const body = raw.slice(1);
    if (marker === "+") {
      current.lines.push({ kind: "add", text: body, oldNo: null, newNo: newNo++ });
    } else if (marker === "-") {
      current.lines.push({ kind: "del", text: body, oldNo: oldNo++, newNo: null });
    } else if (marker === " ") {
      current.lines.push({ kind: "ctx", text: body, oldNo: oldNo++, newNo: newNo++ });
    }
  }
  return files;
}

/** Finds the rendered line that carries a given new-side line number in a file. */
export function findNewLine(files: DiffFile[], path: string, line: number): DiffLine | undefined {
  return files.find((f) => f.path === path)?.lines.find((l) => l.newNo === line);
}
