import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * release.sh checks. The script cannot run end to end in a test (it publishes),
 * so its pure helpers are cut out of the file and run in bash, and the step
 * wiring around them is pinned by its text. Ported from tailscale-mcp's
 * src/fullpass-release.test.ts (2a8617e).
 */
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const releaseSh = readFileSync(join(REPO_ROOT, "release.sh"), "utf8").replace(/\r\n/g, "\n");

/** The text of a top-level `name() { ... }` function in release.sh. */
function shellFunction(name: string): string {
  const start = releaseSh.indexOf(`\n${name}() {\n`);
  if (start === -1) throw new Error(`release.sh has no ${name}()`);
  const end = releaseSh.indexOf("\n}\n", start);
  return releaseSh.slice(start + 1, end + 2);
}

/**
 * A bash that runs scripts, or null. On Windows, System32\bash.exe and the
 * WindowsApps alias are WSL launchers, not Git Bash, so they are skipped.
 */
function findBash(): string | null {
  if (process.platform !== "win32") return "bash";
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir || /\\(system32|windowsapps)\\?$/i.test(dir)) continue;
    const candidate = join(dir, "bash.exe");
    if (existsSync(candidate)) return candidate;
  }
  for (const candidate of ["C:\\Program Files\\Git\\bin\\bash.exe", "C:\\Program Files\\Git\\usr\\bin\\bash.exe"]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}
const BASH = findBash();

/**
 * Runs `script` (with release.sh's `fns` defined first) in bash; args are $1...
 * A value that must keep a trailing CR goes in `env`: MSYS bash strips one from
 * argv on Windows, but not from the environment.
 */
function runBash(fns: string[], script: string, args: string[] = [], env: Record<string, string> = {}): string {
  if (!BASH) throw new Error("no bash");
  const body = `${fns.map(shellFunction).join("\n")}\n${script}\n`;
  const r = spawnSync(BASH, ["-c", body, "release-test", ...args], {
    encoding: "utf8",
    // Generous: the resume case runs ~20 git commands, slow on Windows.
    timeout: 90_000,
    windowsHide: true,
    env: { ...process.env, ...env },
  });
  if (r.status !== 0) throw new Error(`bash exited ${r.status}: ${r.stderr}`);
  return r.stdout.trim();
}

describe("release.sh mcp-publisher pin", () => {
  it("pins 1.8.23 and downloads that release, not latest", () => {
    expect(releaseSh).toMatch(/^ {2}MCP_PUBLISHER_VERSION=1\.8\.23$/m);
    expect(releaseSh).toContain(
      "https://github.com/modelcontextprotocol/registry/releases/download/v${MCP_PUBLISHER_VERSION}/mcp-publisher_${OS}_${ARCH}.tar.gz",
    );
    expect(releaseSh).not.toContain("releases/latest/download");
    // The cached binary must report the pinned version before it is used.
    expect(releaseSh).toContain('*"mcp-publisher ${MCP_PUBLISHER_VERSION} "*) ;;');
  });

  it("embeds the official v1.8.23 tarball SHA-256 for every platform", () => {
    const pinned: Record<string, string> = {
      darwin_amd64: "6f322f40c026617fa52d12fc759a180cb39a1b5faa4f6952d214985cb5dbb734",
      darwin_arm64: "8de65360d7f6334132f71418459eed525932f57f664bfaf1b9923b9df35c3a00",
      linux_amd64: "d338561760933e87af6dfce4673b0b9e76d2bb7b954f8d090a9285a77a2d449c",
      linux_arm64: "e51a5525015dafba9ec38a5a2efc624b9a224c0a5f6263332656b6e7ed53edf8",
      windows_amd64: "69addf31645af2fb8f2ca488efb5176237441f4b18e36f4fd55f9520a8980bcc",
      windows_arm64: "fb9ca557dcdcf13936b50f1ad06049c728d26c0682d99ce1ffc186bdcb2bbdd6",
    };
    const found = Object.fromEntries(
      [...releaseSh.matchAll(/^ {4}([a-z]+_[a-z0-9]+)\) +MP_SHA256=([0-9a-f]{64}) ;;$/gm)].map((m) => [m[1], m[2]]),
    );
    expect(found).toEqual(pinned);
    // Anything else has no hash, and no hash fails closed unless MCP_PUBLISHER is set.
    expect(releaseSh).toMatch(/^ {4}\*\) MP_SHA256="" ;;$/m);
    expect(releaseSh).toContain(
      '[ -n "$MP_SHA256" ] || fail "No pinned mcp-publisher checksum for ${OS}/${ARCH} -- set MCP_PUBLISHER to a binary you trust"',
    );
    expect(releaseSh.indexOf('if [ -n "${MCP_PUBLISHER:-}" ]; then\n    MP="$MCP_PUBLISHER"')).toBeGreaterThan(-1);
  });

  it("verifies the tarball before installing it, and writes the sidecar only after", () => {
    const check = releaseSh.indexOf('if [ "$MP_GOT_SHA" != "$MP_SHA256" ]; then');
    expect(check).toBeGreaterThan(-1);
    expect(releaseSh.indexOf('MP_GOT_SHA=$(mp_sha256 "$MP_TMP/mp.tar.gz")')).toBeLessThan(check);
    expect(releaseSh.indexOf('tar xzf "$MP_TMP/mp.tar.gz"')).toBeGreaterThan(check);
    expect(releaseSh.indexOf('> "$MP_SIDECAR"')).toBeGreaterThan(check);
    expect(releaseSh).toContain("curl -fsSL --retry 2 -o");
  });

  it("caches per version and os/arch, reused only with a sidecar naming the pinned hash", () => {
    expect(releaseSh).toContain('MP="$HOME/.local/bin/mcp-publisher-v${MCP_PUBLISHER_VERSION}-${OS}_${ARCH}"');
    expect(releaseSh).toContain('MP_SIDECAR="${MP}.sha256"');
    expect(releaseSh).toContain(`[ "$(sed -n 's/^tarball=//p' "$MP_SIDECAR")" = "$MP_SHA256" ]`);
    expect(releaseSh).toContain(`[ "$(sed -n 's/^binary=//p' "$MP_SIDECAR")" = "$(mp_sha256 "$MP")" ]`);
    expect(releaseSh).toContain(`printf 'tarball=%s\\nbinary=%s\\n' "$MP_SHA256" "$(mp_sha256 "$MP")" > "$MP_SIDECAR"`);
    // The old unversioned cache path is gone.
    expect(releaseSh).not.toContain("$HOME/.local/bin/mcp-publisher}");
  });

  it("takes ARCH from mcp_publisher_arch, not uname -m alone", () => {
    expect(releaseSh).not.toMatch(/^ *ARCH=\$\(uname -m/m);
    expect(releaseSh).toContain(
      'ARCH=$(mcp_publisher_arch "$OS" "$(uname -m)" "${PROCESSOR_ARCHITEW6432:-}" "${PROCESSOR_ARCHITECTURE:-}" "${PROCESSOR_IDENTIFIER:-}")',
    );
    // Defined at top level, before step 7 calls it.
    expect(releaseSh.indexOf("\nmcp_publisher_arch() {\n")).toBeLessThan(
      releaseSh.indexOf('step 7 "Publish to MCP Registry"'),
    );
  });

  it.skipIf(!BASH)("mcp_publisher_arch maps each host to the asset arch", () => {
    const arch = (...a: string[]) => runBash(["mcp_publisher_arch"], 'mcp_publisher_arch "$@"', a);
    // x64 Git Bash under emulation on ARM64 Windows: only PROCESSOR_IDENTIFIER tells.
    expect(arch("windows", "x86_64", "", "AMD64", "ARMv8 (64-bit) Family 8 Model 1 Revision 201, Qualcomm")).toBe(
      "arm64",
    );
    expect(arch("windows", "x86_64", "", "ARM64", "ARMv8 (64-bit) Family 8")).toBe("arm64");
    expect(arch("windows", "i686", "ARM64", "x86", "ARMv8 (64-bit)")).toBe("arm64");
    expect(arch("windows", "x86_64", "", "AMD64", "Intel64 Family 6 Model 154 Stepping 3, GenuineIntel")).toBe("amd64");
    expect(arch("windows", "x86_64", "AMD64", "x86", "AMD64 Family 25")).toBe("amd64");
    expect(arch("linux", "aarch64", "", "", "")).toBe("arm64");
    expect(arch("linux", "x86_64", "", "", "")).toBe("amd64");
    expect(arch("darwin", "arm64", "", "", "")).toBe("arm64");
    expect(arch("darwin", "x86_64", "", "", "")).toBe("amd64");
    // The Windows-only environment is ignored elsewhere.
    expect(arch("linux", "x86_64", "", "", "ARMv8")).toBe("amd64");
  });
});

describe("release.sh MCP Registry token check", () => {
  // Real-shaped, not real: ghp_ plus 36 alphanumerics.
  const PAT = "ghp_Ab1Cd2Ef3Gh4Ij5Kl6Mn7Op8Qr9St0UvWxYz";

  it.skipIf(!BASH)("registry_token_accepted takes only a whole classic PAT", () => {
    const accepted = (token: string) =>
      runBash(["registry_token_accepted"], 'if registry_token_accepted "$TOKEN"; then echo yes; else echo no; fi', [], {
        TOKEN: token,
      });
    expect(accepted(PAT)).toBe("yes");
    expect(accepted("ghp_")).toBe("no");
    // A CRLF ~/.bash_profile line leaves a CR on the exported value.
    expect(accepted(`${PAT}\r`)).toBe("no");
    expect(accepted(`gho_${PAT.slice(4)}`)).toBe("no");
    expect(accepted(`github_pat_${PAT.slice(4)}`)).toBe("no");
    expect(accepted(`${PAT} `)).toBe("no");
    expect(accepted("")).toBe("no");
  });

  it.skipIf(!BASH)("resolve_registry_auth names the CR case without printing the token", () => {
    const resolve = (token: string) =>
      runBash(
        ["registry_token_accepted", "resolve_registry_auth"],
        'fail() { echo "FAIL: $1"; exit 0; }\nMCP_REGISTRY_TOKEN="$TOKEN" resolve_registry_auth\necho "ok"',
        [],
        { TOKEN: token },
      );
    expect(resolve(PAT)).toBe("ok");
    const cr = resolve(`${PAT}\r`);
    expect(cr).toMatch(/^FAIL: MCP_REGISTRY_TOKEN starts with ghp_ but is not a whole classic PAT/);
    expect(cr).toContain("trailing CR");
    expect(cr).not.toContain(PAT.slice(4));
    expect(resolve("gho_abc")).toMatch(/^FAIL: MCP_REGISTRY_TOKEN is a gho_ token, not a classic PAT/);
  });

  it("is checked in pre-flight, before step 1, and again at step 7", () => {
    const preflight = releaseSh.indexOf("if [ -f server.json ]; then\n  resolve_registry_auth\n");
    expect(preflight).toBeGreaterThan(releaseSh.indexOf("resolve_registry_auth() {"));
    expect(preflight).toBeLessThan(releaseSh.indexOf('step 1 "'));
    const step7 = releaseSh.indexOf('step 7 "Publish to MCP Registry"');
    expect(releaseSh.indexOf("\n  resolve_registry_auth\n", step7)).toBeGreaterThan(step7);
  });
});

describe("release.sh resume after the push", () => {
  it("pre-flight needs only origin/main to contain HEAD once the tag is on origin at HEAD", () => {
    // origin/main moving past the release commit made the old check fail, and
    // pulling moved HEAD off the tag, so the resume could not run at all.
    const at = releaseSh.indexOf("\nif release_tag_pushed_at_head; then\n");
    expect(at).toBeGreaterThan(-1);
    expect(releaseSh.slice(at)).toMatch(
      /^\nif release_tag_pushed_at_head; then\n {2}if ! git merge-base --is-ancestor HEAD origin\/main; then\n {4}fail /,
    );
    const ordinary = releaseSh.indexOf("\nelif ! git merge-base --is-ancestor origin/main HEAD; then\n", at);
    expect(ordinary).toBeGreaterThan(at);
    // Fetched before either check, and defined before pre-flight calls it.
    expect(releaseSh.lastIndexOf("git fetch origin main ||", at)).toBeGreaterThan(-1);
    expect(releaseSh.indexOf("\nrelease_tag_pushed_at_head() {\n")).toBeLessThan(at);
    expect(releaseSh).toContain('git ls-remote --tags origin "refs/tags/v${VERSION}"');
  });

  it("step 4 skips the push when the tag and commit are already on origin", () => {
    const step4 = releaseSh.slice(releaseSh.indexOf('step 4 "Push to origin"'), releaseSh.indexOf('step 5 "'));
    expect(step4).toMatch(
      /\nif release_tag_pushed_at_head && git merge-base --is-ancestor HEAD origin\/main; then\n {2}info "[^"]*nothing to push"\nelse\n {2}git push origin main --follow-tags\n/,
    );
    // The skip must not bypass the tag-drift check above it.
    expect(step4.indexOf('fail "Tag v${VERSION} exists on origin at')).toBeLessThan(
      step4.indexOf("if release_tag_pushed_at_head"),
    );
  });

  it.skipIf(!BASH)(
    "release_tag_pushed_at_head reads the local and origin tag against HEAD",
    () => {
      const work = mkdtempSync(join(tmpdir(), "ansible-mcp-release-"));
      try {
        const out = runBash(
          ["release_tag_pushed_at_head"],
          [
            "set -e",
            'cd "$WORK"',
            "export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.invalid GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.invalid",
            "export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null",
            'q() { git -c init.defaultBranch=main -c core.hooksPath=/dev/null -c tag.gpgSign=false -c commit.gpgSign=false "$@" >/dev/null 2>&1; }',
            'check() { if release_tag_pushed_at_head; then echo "$1=yes"; else echo "$1=no"; fi; }',
            "q init --bare origin.git",
            "q clone origin.git a && cd a",
            "q commit --allow-empty -m one && q push origin HEAD:main",
            "VERSION=1.2.3",
            'q commit --allow-empty -m "v${VERSION}" && q tag -a "v${VERSION}" -m "v${VERSION}"',
            "check local-only",
            'q push origin HEAD:main "refs/tags/v${VERSION}"',
            "check pushed",
            // Someone else moves origin/main past the release commit.
            "(cd .. && q clone origin.git b && cd b && q commit --allow-empty -m later && q push origin HEAD:main)",
            "q fetch origin main",
            "check moved-on",
            "git merge-base --is-ancestor HEAD origin/main && echo contained=yes",
            // Pulling moves HEAD off the tag.
            "q merge --ff-only origin/main",
            "check pulled",
            'q reset --hard "v${VERSION}^{commit}"',
            // A different tag object of the same name on origin is drift, not a resume.
            'q tag -d "v${VERSION}" && q tag -a "v${VERSION}" -m "re-tagged"',
            "check drift",
            "VERSION=9.9.9",
            "check other-version",
          ].join("\n"),
          [],
          { WORK: work },
        );
        expect(out.split("\n")).toEqual([
          "local-only=no",
          "pushed=yes",
          "moved-on=yes",
          "contained=yes",
          "pulled=no",
          "drift=no",
          "other-version=no",
        ]);
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    },
    120_000,
  );
});

describe("release.sh has no CI release path", () => {
  it("names no workflow, Actions, OIDC or CI-mode branch", () => {
    // This repo never runs GitHub Actions; the workstation is the only publisher.
    for (const text of [releaseSh, readFileSync(join(REPO_ROOT, "scripts", "lint.mjs"), "utf8")]) {
      expect(text).not.toMatch(/release\.yml|github actions|oidc|IS_CI|GITHUB_REF_NAME|--provenance|gh run /i);
    }
    // A version argument is required: there is no tag-derived CI mode.
    expect(releaseSh).toMatch(/^if \[ -z "\$VERSION" \]; then\n {2}echo "Usage: /m);
    // Exactly one npm publish, the workstation's.
    expect([...releaseSh.matchAll(/^\s*if npm publish /gm)]).toHaveLength(1);
  });

  it("documents that mcp-publisher reads MCP_GITHUB_TOKEN when -token is empty", () => {
    // github-at.go, v1.3.6 through v1.8.23: an empty -token falls back to it.
    expect(releaseSh).toContain('reads os.Getenv("MCP_GITHUB_TOKEN") when -token is');
    expect(releaseSh).not.toMatch(/reads no token env/i);
  });
});

describe("release.sh MCP Registry login", () => {
  it("hands every login the checked token in MCP_GITHUB_TOKEN, never on the command line", () => {
    // On the command line (-token) the PAT shows in the process list; the
    // first login and the per-retry refresh both use the env form.
    const logins = [...releaseSh.matchAll(/^[^\n]*"\$MP" login github[^\n]*/gm)].map((m) => m[0]);
    expect(logins).toHaveLength(2);
    for (const login of logins) {
      expect(login).toMatch(
        /^\s*MCP_GITHUB_TOKEN="\$MCP_REGISTRY_LOGIN_TOKEN" mcp_bounded "\$MP" login github >\/dev\/null \\$/,
      );
      expect(login).not.toMatch(/-token/);
    }
    // No executable line or operator hint passes -token (comments may name the flag).
    const code = releaseSh.split("\n").filter((l) => !/^\s*#/.test(l));
    expect(code.filter((l) => /login github[^\n]*-token/.test(l))).toEqual([]);
  });

  it.skipIf(!BASH)("the login line passes MCP_GITHUB_TOKEN through mcp_bounded and drops it after", () => {
    // release.sh's own first login line, run against a stub mcp-publisher that
    // prints its argv and whether the env var reached it; mcp_bounded runs it
    // directly (no timeout binary).
    const loginLine = releaseSh.match(/^\s*([^\n#]*"\$MP" login github[^\n]*?) >\/dev\/null \\$/m)?.[1];
    if (!loginLine) throw new Error("release.sh has no login line");
    const dir = mkdtempSync(join(tmpdir(), "mp-stub-"));
    try {
      const out = runBash(
        ["mcp_bounded"],
        [
          'MP="$1"',
          `printf '#!/bin/bash\\necho "argv=$*"\\necho "env=\${MCP_GITHUB_TOKEN:-unset}"\\n' > "$MP"`,
          'chmod +x "$MP"',
          "MCP_TIMEOUT_READY=1 MCP_TIMEOUT_BIN=",
          "unset MCP_GITHUB_TOKEN",
          "MCP_REGISTRY_LOGIN_TOKEN=ghp_stubtoken123",
          loginLine,
          'echo "after=${MCP_GITHUB_TOKEN:-unset}"',
        ].join("\n"),
        [join(dir, "mcp-publisher").replace(/\\/g, "/")],
      );
      expect(out.split(/\r?\n/)).toEqual(["argv=login github", "env=ghp_stubtoken123", "after=unset"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
