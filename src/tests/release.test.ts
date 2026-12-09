import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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
    timeout: 20_000,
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
