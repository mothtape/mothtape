import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as gh from "../../factory/lib/github";

// The GitHub layer shells out to `gh`; these tests replace that one function and check what
// is asked for and how the answer is read. (vi.mock is hoisted above the imports.)
const { must } = vi.hoisted(() => ({ must: vi.fn<(cmd: string, args: string[]) => string>() }));
vi.mock("../../factory/lib/sh", () => ({
  must: (cmd: string, args: string[]) => must(cmd, args),
  run: vi.fn(),
  json: (text: string) => JSON.parse(text),
}));

beforeEach(() => {
  vi.stubEnv("GITHUB_REPOSITORY", "mothtape/mothtape");
  must.mockReset();
});
afterAll(() => vi.unstubAllEnvs());

const issue = (number: number, createdAt: string) => ({
  number,
  title: `t${number}`,
  body: "",
  url: "",
  state: "OPEN",
  labels: [{ name: "ready-for-agent" }],
  createdAt,
});

describe("listReadyIssues", () => {
  it("asks for the whole backlog, not the newest 50, and returns the oldest first", () => {
    must.mockReturnValue(JSON.stringify([issue(3, "2026-03-01"), issue(1, "2026-01-01"), issue(2, "2026-02-01")]));
    expect(gh.listReadyIssues().map((i) => i.number)).toEqual([1, 2, 3]);
    const args = must.mock.calls[0]![1];
    expect(Number(args[args.indexOf("--limit") + 1])).toBeGreaterThanOrEqual(1000);
  });
});

describe("paginated reads", () => {
  it("issueComments reads every page of a busy thread", () => {
    const page = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: from + i, body: "", user: { login: "x" }, created_at: "", updated_at: "" }));
    must.mockReturnValue(JSON.stringify([page(1, 100), page(101, 100), page(201, 7)]));
    expect(gh.issueComments(11)).toHaveLength(207);
    expect(must.mock.calls[0]![1]).toEqual(expect.arrayContaining(["--paginate", "--slurp"]));
  });

  it("checkRuns keeps every run from every page, with the app and commit readiness checks against", () => {
    const run = (id: number, slug: string) => ({ id, name: "ci", head_sha: "abc", app: { slug }, status: "completed", conclusion: "success" });
    must.mockReturnValue(JSON.stringify([{ total_count: 2, check_runs: [run(1, "github-actions")] }, { total_count: 2, check_runs: [run(2, "other")] }]));
    expect(gh.checkRuns("abc").map((c) => [c.id, c.app?.slug])).toEqual([
      [1, "github-actions"],
      [2, "other"],
    ]);
  });

  it("pullFiles lists past the 100 files `gh pr view` stops at", () => {
    const files = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ filename: `src/f${from + i}.ts` }));
    must.mockReturnValue(JSON.stringify([files(0, 100), files(100, 100), [{ filename: ".github/workflows/ci.yml" }]]));
    const paths = gh.pullFiles(11);
    expect(paths).toHaveLength(201);
    expect(paths.at(-1)).toBe(".github/workflows/ci.yml");
  });
});

describe("closingIssues", () => {
  const ref = (number: number, owner = "mothtape", name = "mothtape") => ({
    number,
    url: `https://github.com/${owner}/${name}/issues/${number}`,
    repository: { name, owner: { login: owner } },
  });

  it("takes the tickets from GitHub's own closing references, not from a pattern over the description", () => {
    must.mockReturnValue(JSON.stringify({ closingIssuesReferences: [ref(9), ref(12)] }));
    expect(gh.closingIssues(11)).toEqual([9, 12]);
    expect(must.mock.calls[0]).toEqual(["gh", ["pr", "view", "11", "--repo", "mothtape/mothtape", "--json", "closingIssuesReferences"]]);
  });

  it("never takes another repository's issue for the ticket", () => {
    must.mockReturnValue(JSON.stringify({ closingIssuesReferences: [ref(3, "someone", "else"), ref(9), ref(9)] }));
    expect(gh.closingIssues(11)).toEqual([9]);
  });

  it("reads a reference without repository fields by its URL, and an empty list as no ticket", () => {
    expect(gh.closingIssueNumbers([{ number: 4, url: "https://github.com/Mothtape/Mothtape/issues/4" }, { number: 5, url: "https://github.com/x/y/issues/5" }], "mothtape/mothtape")).toEqual([4]);
    must.mockReturnValue(JSON.stringify({ closingIssuesReferences: [] }));
    expect(gh.closingIssues(11)).toEqual([]);
  });

  it("throws when GitHub cannot be asked, so the caller stops instead of fixing blind", () => {
    must.mockImplementation(() => {
      throw new Error("gh: HTTP 502");
    });
    expect(() => gh.closingIssues(11)).toThrow(/502/);
  });
});

describe("currentLabeler", () => {
  const labeled = (login: string, at: string, name = "ready-for-agent") => ({ event: "labeled", created_at: at, label: { name }, actor: { login } });
  const unlabeled = (login: string, at: string) => ({ event: "unlabeled", created_at: at, label: { name: "ready-for-agent" }, actor: { login } });

  it("returns who added the label that is on the ticket now", () => {
    expect(gh.currentLabeler([labeled("maintainer", "2026-01-01"), labeled("someone", "2026-01-02", "bug")], "ready-for-agent")).toBe("maintainer");
  });

  it("does not let a removed label authorize the ticket", () => {
    expect(gh.currentLabeler([labeled("maintainer", "2026-01-01"), unlabeled("maintainer", "2026-01-02")], "ready-for-agent")).toBeNull();
  });

  it("credits the latest adder after a remove and re-add", () => {
    const events = [labeled("maintainer", "2026-01-01"), unlabeled("maintainer", "2026-01-02"), labeled("drive-by", "2026-01-03")];
    expect(gh.currentLabeler(events, "ready-for-agent")).toBe("drive-by");
  });

  it("nobody when the label was never added", () => {
    expect(gh.currentLabeler([], "ready-for-agent")).toBeNull();
  });
});
