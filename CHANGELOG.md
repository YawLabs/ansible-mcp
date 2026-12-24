# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.10] -- 2026-12-23

### Changed
- **The oam floor is now 0.29.0** (`OAM_MIN` in `bin/ansible-mcp.mjs`), the latest oam
  release. 0.28.0 and older, dev builds included, are now below the floor: the
  launcher passes them over, and a host on one hands off. 0.29.0 changes no runtime
  behavior: the v0.28.0..v0.29.0 diff is conformance-harness only (`xtask/` -- the #546
  watchdog-probe distinction and two HTTP/2 GOAWAY cases), with every `crates/` runtime
  file byte-identical between the tags (measured on the local oam checkout: `git diff
  v0.28.0 v0.29.0 -- crates/` is empty), so nothing in the launcher calls anything new.
  Verified on the installed oam 0.29.0 (`oam --version` -> "oam 0.29.0") hosted as
  `oam run dist/index.js`: a full MCP handshake listing all 11 tools, typecheck clean,
  suite green.
- **The Yaw MCP floor is now 1.2.13** (`YAW_MCP_MIN` in
  `scripts/check-yaw-mcp-floor.mjs`, and the README's "Tested with" line). 1.2.13 still
  pins `@yawlabs/mcp-compliance` `0.21.5` exactly, so `YAW_MCP_COMPLIANCE_RANGE` and
  the devDependency are unchanged. 1.2.13's changes are the gateway's own oam floor
  moving to 0.29.0 plus re-measured 0.29.0 notes: nothing in the server-repo contract
  changes.

## [0.1.9] -- 2026-12-21

### Changed
- oam floor raised to 0.28.0 (`OAM_MIN` in `bin/ansible-mcp.mjs`), the latest oam
  release. oam 0.27.x and older, dev builds included, are now below the floor: the
  launcher passes them over, and a host on one hands off. 0.28.0 is runtime and
  package-manager fixes -- `process.execArgv`/`process._eval` for eval flags and the
  `fork()` eval strip, `Hash#update` on detached views, a single read of
  `child_process`'s `windowsVerbatimArguments`, layout-memo invalidation on writing
  `fs.open`, the code-cache sweep keeping its newest blob, an O(1) HTTP pool idle
  reaper, `oam update` skipping missing
  optional peers and `oam install` pruning `extraneous` lockfile entries,
  `OAM_TRUST_FILE` reporting a missing file as `OAM-PKG0007` -- with the hostable
  node-flag tables (`NODE_STYLE_FLAGS`, `SPACED_VALUE_FLAGS`) byte-identical to
  0.27.0. Nothing here uses those surfaces, so no code changed. Verified on the
  installed oam 0.28.0 (aarch64-pc-windows-msvc, `oam --version` -> "oam 0.28.0"):
  `oam run dist/index.js` completes a full MCP handshake listing all 11 tools, and
  `oam check .` is clean and writes nothing into the working directory.
- Yaw MCP floor raised to 1.2.12 (`YAW_MCP_MIN`, README "Tested with Yaw MCP 1.2.12 or
  newer"). 1.2.12 still pins `@yawlabs/mcp-compliance` `0.21.5` exactly, so the
  devDependency and `YAW_MCP_COMPLIANCE_RANGE` are unchanged. 1.2.12's changes are the
  `yaw-mcp logs --follow` rotation-gap fix and the gateway's own oam floor moving to
  0.28.0: nothing in the server-repo contract changes.
- Development dependency `typescript` stays on `^7.1.2` (already bumped in 0.1.8);
  re-verified `tsc --noEmit` and `oam check .` clean on TypeScript 7.1.2, `npm run
  lint:fix` no changes, suite green (221 passed, 22 skipped).

## [0.1.8] -- 2026-12-20

### Changed
- oam floor raised to 0.27.0 (`OAM_MIN` in `bin/ansible-mcp.mjs`), the latest oam
  release. oam 0.26.1 and older, 0.26.1 dev builds included, are now below the floor:
  the launcher passes them over, and a host on one hands off. oam 0.27.0 adds
  per-invocation lifecycle-script trust for `install`/`add`/`update`, accepts
  `--enable-source-maps`/`--process-timeout` on the hostable node-flag surface, honors
  `child.unref()`/`ref()`, starts a POSIX `detached: true` child in a new session, and
  honors `windowsVerbatimArguments` on non-shell Windows spawns; `oam run`, `oam
  compile` and `oam check` are unchanged, and nothing here uses
  `oam install`/`add`/`update`. Verified on the installed oam 0.27.0
  (aarch64-pc-windows-msvc, `oam --version` -> "oam 0.27.0") hosted as
  `oam run dist/index.js`: a full MCP handshake listing all 11 tools,
  `ansible_role_interface` served (2 entry points, 5 defaults, 1 dependency), and
  `oam check .` writes nothing into the working directory.
- Yaw MCP floor raised to 1.2.11 (`YAW_MCP_MIN`, README "Tested with Yaw MCP 1.2.11 or
  newer"). 1.2.11 still pins `@yawlabs/mcp-compliance` `0.21.5` exactly, so the
  devDependency and `YAW_MCP_COMPLIANCE_RANGE` are unchanged. 1.2.11's changes are to
  the gateway's own oam launch surface (its oam floor moved to 0.27.0,
  `--pending-deprecation` and `--process-timeout` added to the hostable node flags,
  `--enable-source-maps` reclassified, and the Windows `npx` rewrite gated on the host
  oam version): nothing in the server-repo contract changes. All 11 tools already
  carry `readOnlyHint: true`, so they are not refused under Yaw MCP 1.2.8's
  `readOnly: true` policy.
- Development dependency `typescript` bumped to `^7.1.2` (was `^7.0.2`); `tsc --noEmit`
  and `oam check .` are clean on it, `npm run lint:fix` reported no changes, and the
  suite passes (221 passed, 22 skipped, 13 files passed + 1 skipped).

## [0.1.7] -- 2026-12-16

### Security
- `release.sh` passes the registry token to `mcp-publisher login github` in the
  `MCP_GITHUB_TOKEN` environment variable instead of `-token`, on the first login and on
  every retry refresh, so the PAT no longer appears in the process list during the login.

### Changed
- oam floor raised to 0.25.0 (`OAM_MIN` in `bin/ansible-mcp.mjs`), the latest oam
  release. oam 0.24.0 and older, 0.24.0 dev builds included, are now below the floor:
  the launcher passes them over, and a host on one hands off. oam 0.25.0 is a
  package-manager release (install/add/update and the .npmrc handling); the `oam run`
  and `oam check` paths this repo uses are unchanged, and re-verified through the
  launcher on oam 0.25.0 (`ANSIBLE_MCP_RUNTIME=oam`, and in-process under
  `oam run bin/ansible-mcp.mjs`): MCP handshake, tools/list (11 tools),
  `ansible_role_interface` and `ansible_upgrade_impact`'s argument checks, with the
  same answers as on Node.
- Yaw MCP floor raised to 1.2.10 (`YAW_MCP_MIN`, README "Tested with Yaw MCP 1.2.10 or
  newer"); `@yawlabs/mcp-compliance` pinned to `0.21.5` exact (was `^0.20.4`), the
  grader Yaw MCP 1.2.10 pins. All 11 tools already carry `readOnlyHint: true`, so they
  are not refused under Yaw MCP 1.2.8's `readOnly: true` policy.

## [0.1.6] -- 2026-11-29

### Security
- `ansible_config` runs `ansible-config dump -t base` (was no `-t`). ansible-core 2.22
  made every `ansible-config` action default to `-t all`, which imports every plugin in
  the plugin paths an ansible.cfg configures (`lookup_plugins = ./x` runs `./x/*.py`),
  and the dump is the one Ansible child that runs without the safety env. Measured on
  ansible-core 2.22.0: the default dump imported a marker plugin from each of the
  lookup, callback, inventory and vars paths, `-t base` none; on 2.16.20, 2.18.20 and
  2.21.6 `-t base` returns the same dump as before. New `plugin-paths/` fixture and an
  integration test pin it (fails without the flag on 2.22.0).

### Changed
- oam floor raised to 0.22.0 (`OAM_MIN` in `bin/ansible-mcp.mjs`), the latest oam
  release. oam 0.21.1 and older, 0.21.1 dev builds included, are now below the floor:
  the launcher passes them over, and a host on one hands off. Re-verified through the
  launcher on oam 0.22.0 (`ANSIBLE_MCP_RUNTIME=oam`, and in-process under
  `oam run bin/ansible-mcp.mjs`): MCP handshake, tools/list (11 tools),
  `ansible_role_interface` and `ansible_upgrade_impact`'s argument checks, with the
  same answers as on Node.
- Yaw MCP floor raised to 1.1.18 (`YAW_MCP_MIN`, README "Tested with Yaw MCP 1.1.18 or
  newer"); `@yawlabs/mcp-compliance` stays `^0.20.4`, the range Yaw MCP 1.1.18 pins.
- Verified against ansible-core 2.22.0 and ansible-lint 26.11.1 (the full integration
  lane, Python 3.13): README requirements name them beside 2.21.5 / 26.10.1. The
  fixture regeneration recipe pins ansible-core 2.21.5 / ansible-lint 26.10.1, since
  2.22 dropped Python 3.12 on the controller.
- `@biomejs/biome` `~2.6.9` (was `~2.4.11`); `biome.json` migrated (`preset`), and the
  fixtures exclude rewritten as `!**/src/tests/fixtures` because 2.6 no longer honoured
  the trailing-slash form and reformatted the captured YAML and vault payloads.
  `@types/node` 26.6.11 in the lockfile. Dev tooling only.
- The release pre-flight checks the Yaw MCP floor: `scripts/check-yaw-mcp-floor.mjs`
  (`npm run check:yaw-mcp-floor`) fails on drift between `YAW_MCP_MIN` 1.1.13, the README's
  "Yaw MCP 1.1.13 or newer" and the `@yawlabs/mcp-compliance` devDependency (`^0.20.4`, the range
  Yaw MCP 1.1.13 pins), and warns without failing when a newer @yawlabs/mcp is published.
  Release tooling and docs only.

## [0.1.5] -- 2026-11-16

### Security
- `overrides` raised to clear GHSA-rmxm-3fg6-px4f in `@hono/node-server`
  (reached through `@modelcontextprotocol/sdk`): `@hono/node-server` `^2.1.3`
  (was `^1.19.15`, which pinned the vulnerable 1.x line), hono `^4.13.16`,
  fast-uri `^3.1.9`, ip-address `^10.7.6`, qs `^6.17.1`. `npm audit` reports 0.

## [0.1.4] -- 2026-11-15

### Changed
- oam floor raised to 0.20.2 (`OAM_MIN` in `bin/ansible-mcp.mjs`), the latest
  oam release. oam 0.20.1 and older, 0.20.1 dev builds included, are now below
  the floor: the launcher passes them over, and a host on one hands off.
  Re-verified through the launcher on oam 0.20.2 (`ANSIBLE_MCP_RUNTIME=oam`, and
  in-process under `oam run bin/ansible-mcp.mjs`): MCP handshake, tools/list
  (11 tools), `ansible_role_interface` and `ansible_upgrade_impact`'s argument
  checks, with the same answers as on Node.
- `@modelcontextprotocol/sdk` range raised to `^1.32.2` (was `^1.32.1`), the
  range Yaw MCP 1.1.13 pins. `@yawlabs/mcp-compliance` was already on its
  `^0.20.4`.

### Security
- Lockfile-only `npm audit fix`: body-parser 2.4.0, hono 4.13.18,
  `@hono/node-server` 1.19.19, fast-uri 3.1.9, undici 8.12.4 and vitest /
  `@vitest/mocker` 4.1.12 pick up their published advisories' fixes. No
  `package.json` range changed.

## [0.1.3] -- 2026-10-30

### Changed
- oam floor raised to 0.19.1 (`OAM_MIN` in `bin/ansible-mcp.mjs`), the latest
  oam release. oam 0.19.0 and older, 0.19.0 dev builds included, are now below
  the floor: the launcher passes them over, and a host on one hands off.
  Re-verified through the launcher on oam 0.19.1: MCP handshake, tools/list,
  `ansible_role_interface` and `ansible_upgrade_impact`'s argument checks.

### Security
- The `--version` probes (`ansible`, `ansible-lint`, and the per-binary probes
  of `ansible_project_info`) now run under the full safety environment, so
  every Ansible child except `ansible-config dump` gets it, as documented.
  Verified with real ansible-core 2.21.5: no tool runs a `vault_password_file`
  script from the effective ansible.cfg (new integration test forces the
  hostile project's ansible.cfg on every child).

### Fixed
- `scripts/check-oam-floor.mjs` no longer exits 0 in silence when run from a
  junctioned or symlinked checkout: its is-this-the-main-module test now
  realpaths both `process.argv[1]` and the module's own path, as Node does for
  the latter.
- `ansible_check_task_args`: a string `mode` (any key=value `mode=`, or a
  quoted one) that is neither octal nor symbolic (`mode=493`, `0x1ed`) is
  reported; Ansible fails such a task. Key=value values are strings, so
  `mode=755` / `mode=0755` are both 0755 and get no YAML 1.1 hint (checked
  against real Ansible).
- `ansible_collections` / `ansible_upgrade_impact`: shadowing order and the
  site-packages bundle line no longer assume `/`-separated paths. Native
  Windows separators, `\\wsl.localhost` UNC paths, drive paths vs their WSL
  translation, and a COLLECTIONS_PATHS entry ending in `ansible_collections`
  all match; Debian's `dist-packages` bundle is recognised too.
- `ansible_upgrade_impact`: a tarball download that breaks after Galaxy
  answered (`Failed to download collection tar ... <urlopen error ...>`, seen
  as a connection reset in a real run) is a plain "could not reach Galaxy
  server" answer with the cached targets, not a raw ansible-galaxy dump.

## [0.1.2] -- 2026-10-16

### Fixed
- `ansible_check_task_args`: the dict form `action: {module: "command ..."}`
  splits the module string as Ansible does -- the first word is the module,
  the rest is `k=v` (check_raw for the free-form command modules), and those
  args win over the dict's other keys. Before, the whole string was taken as
  the module name and its args were dropped.

## [0.1.1] -- 2026-10-16

### Security
- R1 lookup pre-scan: YAML aliases (values and keys) are resolved, with an
  expansion limit; any `lookup`/`query`/`pipe` mention and a bare `q` inside
  Jinja are flagged; playbooks outside `dir` are scanned at their real path;
  lint folder targets and the no-paths case are walked at any depth (only
  ansible-lint's own excludes skipped); unreadable targets are refused;
  `ansible.legacy.import_playbook` is followed.
- Option injection: dash-leading task keys and role names never reach
  ansible-doc, and dash-leading paths are refused after normalization (a
  `./--fix` lint target no longer becomes `--fix`).
- Redaction: argument_spec and upgrade-report defaults are redacted; learned
  secrets are hidden after in-place URL / inline-credential masking;
  password-only URLs (`redis://:pw@h`) are masked; YAML 1.1 hints no longer
  echo secret values; the inventory fallback learns inventory vars first.

### Fixed
- `ansible_check_task_args`: free-form modules keep non-option `k=v` in the
  command (Ansible's check_raw); the action's own args win over `args:`; list
  options with choices but no `elements` are checked per item.
- `ansible_module_doc`: a deprecated, missing name answers the same on repeat
  calls (the doc cache keeps deprecations).
- The Ansible-side cache never falls back to `/tmp`, and a failed `env` probe
  is not cached; the temp-dir removal guard rejects `..`.
- `ansible_upgrade_impact`: an unevaluable `requires_ansible` says "could not
  evaluate"; a corrupt cached target is moved aside instead of failing every
  call; the cached manifest version is checked; galaxy errors are redacted.
- `release.sh`: refuses a dirty tree, a main behind origin, a missing `jq`,
  and an existing tag that is not HEAD; oam probes have timeouts.

## [0.1.0] -- 2026-10-15

### Added
- Initial release: a read-only MCP server for what is true in THIS Ansible
  checkout on THIS control node. It never runs a play, never runs `--check`,
  never connects to a managed host and never supplies a vault secret.
- `ansible_project_info`: ansible-core version, effective config file,
  collections and roles paths, installed `ansible-*` binaries, detected
  playbooks, inventories, roles and requirements files.
- `ansible_module_doc` and `ansible_module_search`: exact option specs of the
  installed modules and plugins (ansible-doc), with redirects and tombstones
  resolved and the providing collection version.
- `ansible_check_task_args`: tasks (inline YAML or a file) against the installed
  docs -- unknown options, missing required ones, choices, types, suboptions,
  YAML 1.1 traps (`off`, `0755`), deprecated options, duplicate keys -- and
  what ansible-doc cannot check.
- `ansible_role_interface`: argument specs, redacted defaults, undocumented
  defaults, dependencies, vars names and galaxy_info for local and collection
  roles.
- `ansible_inventory`: groups, hosts and inventory-level vars, always redacted;
  whole-file vaults degrade to a per-file view; dynamic inventory off unless
  `ANSIBLE_MCP_ALLOW_DYNAMIC_INVENTORY=1`.
- `ansible_playbook_structure`: syntax check, plays, matched hosts, tasks with
  module and file:line, tags and parse-time deprecation warnings, behind a
  pre-scan that refuses play-level lookups unless
  `ANSIBLE_MCP_ALLOW_PLAY_LOOKUPS=1`.
- `ansible_config`: effective config with origins; galaxy credentials always
  redacted.
- `ansible_collections`: requirements.yml vs installed collections and roles,
  with galaxy constraint semantics and shadowing across collections paths.
- `ansible_lint_summary`: `ansible-lint --offline` grouped by rule. Never fixes.
- `ansible_upgrade_impact`: what breaks in this project's tasks if a collection
  moves to an exact version (removed or moved modules, removed options and
  aliases, newly required options, dropped choices, type and default changes,
  requirements constraints, `requires_ansible`), tied to file:line. Downloads
  only the target into the server's cache (`--no-deps`), reuses it offline.
- Windows support through a command prefix (`ANSIBLE_MCP_COMMAND_PREFIX`, e.g.
  `["wsl.exe","-d","Ubuntu","--exec"]`) with path translation, env forwarding
  (`ANSIBLE_MCP_PASS_ENV`) and the DrvFs `ANSIBLE_CONFIG` rule.
- oam-discovering launcher (`bin/ansible-mcp.mjs`), oam 0.19.0 floor.
