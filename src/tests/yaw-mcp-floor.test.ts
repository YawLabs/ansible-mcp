import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

/**
 * Tests for scripts/check-yaw-mcp-floor.mjs, ported from redis-mcp. The subject
 * lives in scripts/, which tsconfig does not include, so it is exercised as a
 * subprocess, the way release.sh runs it.
 */
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CHECKER = join(REPO_ROOT, "scripts", "check-yaw-mcp-floor.mjs");

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

/** A synthetic repo carrying only the files the checker reads. */
function fixture(files: { compliance?: string; readme?: string; claudeMd?: string }): string {
  const root = mkdtempSync(join(tmpdir(), "ansible-mcp-yaw-floor-"));
  dirs.push(root);
  const devDependencies = files.compliance === undefined ? {} : { "@yawlabs/mcp-compliance": files.compliance };
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "fixture", devDependencies }));
  if (files.readme !== undefined) writeFileSync(join(root, "README.md"), files.readme);
  if (files.claudeMd !== undefined) writeFileSync(join(root, "CLAUDE.md"), files.claudeMd);
  return root;
}

/** Offline on purpose: these cases are about drift, not the registry. */
function runChecker(root: string): { code: number | null; out: string } {
  const r = spawnSync(process.execPath, [CHECKER, "--offline", "--root", root], {
    encoding: "utf8",
    timeout: 60_000,
  });
  return { code: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/** A --import preload URL that replaces globalThis.fetch in the child. */
const stub = (body: string) => "data:text/javascript," + encodeURIComponent(body);

/**
 * Online on purpose: the staleness half. fetch is replaced by the data-URL
 * preload above, so the registry is never contacted.
 */
function runCheckerOnline(root: string, fetchBody: string): { code: number | null; out: string } {
  const r = spawnSync(process.execPath, ["--import", stub(fetchBody), CHECKER, "--root", root], {
    encoding: "utf8",
    timeout: 60_000,
  });
  return { code: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

describe("the Yaw MCP floor is consistent across this repo", () => {
  it("the real repo agrees with itself", () => {
    const r = runChecker(REPO_ROOT);
    expect(r.code, `check-yaw-mcp-floor reported drift in this repo:\n${r.out}`).toBe(0);
    expect(r.out).toMatch(/no drift/);
  });
});

describe("check-yaw-mcp-floor catches drift", () => {
  it("passes a tree with the pinned range and a current claim", () => {
    const r = runChecker(fixture({ compliance: "0.21.5", readme: "Tested with Yaw MCP 1.2.13 or newer.\n" }));
    expect(r.code, r.out).toBe(0);
  });

  it("flags a @yawlabs/mcp-compliance devDependency on another range", () => {
    const r = runChecker(fixture({ compliance: "^0.19.0" }));
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/DRIFT: package\.json pins @yawlabs\/mcp-compliance \^0\.19\.0/);
  });

  it("does not require the devDependency at all", () => {
    const r = runChecker(fixture({ readme: "Tested with Yaw MCP 1.2.13 or newer.\n" }));
    expect(r.code, r.out).toBe(0);
  });

  it("flags a README claim naming the previous floor, with file and line", () => {
    const r = runChecker(fixture({ compliance: "0.21.5", readme: "# x\n\nTested with Yaw MCP 1.2.10 or newer.\n" }));
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/README\.md:3 +says 1\.2\.10/);
  });

  it("flags a stale yaw-mcp claim in CLAUDE.md", () => {
    const r = runChecker(fixture({ claudeMd: "Needs yaw-mcp 1.0.17 or newer.\n" }));
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/CLAUDE\.md:1 +says 1\.0\.17/);
  });

  it("does NOT flag historical mentions of older releases", () => {
    const root = fixture({
      readme:
        "Cutting @yawlabs/mcp 1.0.17 moved the grader.\n" +
        "0.20.2 is the one Yaw MCP 1.1.12 requires.\n" +
        "Yaw MCP keeps the first 100,000 bytes by default.\n" +
        "yaw-mcp set ansible env.ANSIBLE_CONFIG=./ansible.cfg\n",
    });
    const r = runChecker(root);
    expect(r.code, r.out).toBe(0);
  });

  it("flags an unreadable package.json", () => {
    const root = fixture({});
    writeFileSync(join(root, "package.json"), "{not json");
    const r = runChecker(root);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/DRIFT: could not read package\.json/);
  });

  it("flags a missing package.json", () => {
    const root = fixture({});
    rmSync(join(root, "package.json"));
    const r = runChecker(root);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/DRIFT: could not read package\.json/);
  });

  it("flags a v-prefixed stale claim, and passes a v-prefixed current one", () => {
    const stale = runChecker(fixture({ compliance: "0.21.5", readme: "Tested with Yaw MCP v0.0.1 or later.\n" }));
    expect(stale.code, stale.out).toBe(1);
    expect(stale.out).toMatch(/says 0\.0\.1/);
    const current = runChecker(fixture({ compliance: "0.21.5", readme: "Tested with Yaw MCP v1.2.13 or newer.\n" }));
    expect(current.code, current.out).toBe(0);
  });

  it("reports both drift kinds when package.json and the README disagree with the floor", () => {
    const r = runChecker(fixture({ compliance: "^0.19.0", readme: "Tested with Yaw MCP 0.0.1 or newer.\n" }));
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/DRIFT: package\.json pins/);
    expect(r.out).toMatch(/DRIFT: 1 Yaw MCP floor claim/);
  });
});

describe("check-yaw-mcp-floor runs from a junctioned or symlinked checkout", () => {
  // Node realpaths the main module's URL but not process.argv[1], so a raw
  // compare skipped main() when the script was reached through a link: the
  // check printed nothing and exited 0 on a drifting tree.
  it("still reports drift when invoked through a junction to scripts/", () => {
    const linkParent = mkdtempSync(join(tmpdir(), "ansible-mcp-yaw-floor-link-"));
    dirs.push(linkParent);
    const linked = join(linkParent, "scripts");
    symlinkSync(join(REPO_ROOT, "scripts"), linked, "junction");
    const root = fixture({ readme: "Tested with Yaw MCP 0.0.1 or newer.\n" });
    const r = spawnSync(process.execPath, [join(linked, "check-yaw-mcp-floor.mjs"), "--offline", "--root", root], {
      encoding: "utf8",
      timeout: 60_000,
    });
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    expect(r.status, out).toBe(1);
    expect(out).toMatch(/says 0\.0\.1/);
  });
});

describe("check-yaw-mcp-floor staleness check (online, stubbed fetch)", () => {
  // The registry is replaced by a data-URL --import preload, so no network.
  const current = () => fixture({ compliance: "0.21.5", readme: "Tested with Yaw MCP 1.2.13 or newer.\n" });

  it("warns when the latest release is ahead of the floor", () => {
    const r = runCheckerOnline(
      current(),
      `globalThis.fetch = async () => ({ ok: true, json: async () => ({ version: "99.0.0", dependencies: { "@yawlabs/mcp-compliance": "0.21.5" } }) });`,
    );
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/WARNING: @yawlabs\/mcp 99\.0\.0 is the latest/);
  });

  it("warns when the floor's mcp-compliance range has moved", () => {
    const r = runCheckerOnline(
      current(),
      `globalThis.fetch = async () => ({ ok: true, json: async () => ({ version: "1.2.13", dependencies: { "@yawlabs/mcp-compliance": "9.9.9" } }) });`,
    );
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/WARNING: @yawlabs\/mcp 1\.2\.13 is the latest \(mcp-compliance 9\.9\.9\)/);
  });

  it("reports current when the floor matches the latest release", () => {
    const r = runCheckerOnline(
      current(),
      `globalThis.fetch = async () => ({ ok: true, json: async () => ({ version: "1.2.13", dependencies: { "@yawlabs/mcp-compliance": "0.21.5" } }) });`,
    );
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/current: matches the latest @yawlabs\/mcp release/);
  });

  it("never fails when the registry cannot be reached", () => {
    const r = runCheckerOnline(
      current(),
      `globalThis.fetch = async () => { throw new Error("simulated network down"); };`,
    );
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/staleness not checked: simulated network down/);
  });
});
