# FlueBridge

Session-bound evidence recorder for the [Pi](https://pi.dev) coding agent.

FlueBridge mirrors each Pi session's transcript, metadata and hashes to disk,
keyed by the exact session ID - so a run can never attach to the wrong
session. It replaces mtime-based sidecar watchers, which silently attach to
whichever session file was written last.

## Why

A sidecar that watches the session directory by modification time binds to
whatever file it sees written last. Start two sessions at once, or resume an
old one, and the evidence lands on the wrong run. FlueBridge binds by session
ID: the ID is the key, and `latest-session.json` is deliberately never used for
binding.

## Context stats (`extensions/context-stats.ts`)

The second extension in this package. FlueBridge records the evidence;
context-stats tells you how much room is left while you are producing it.

| Surface | What it gives you |
|---|---|
| tool `context_stats` | tokens used / window / percent / remaining, plus session totals |
| command `/context` | the same snapshot in the TUI |

Session totals: input, output, cache read, cache write, total tokens, cost,
cache hit rate, model calls. Context figures come from `ctx.getContextUsage()`;
totals are aggregated from the session entries, so they match what the runtime
already reports.

Pairs naturally with `compaction.enabled: false` in project settings - keep the
automatic summariser out of the way and compact on purpose.

## Requirements

- Pi coding agent (the package declares `@earendil-works/pi-coding-agent` as a
  peer dependency, supplied by the host).
- Node.js as required by your Pi installation (Pi manages its own runtime).

## Install

```bash
# from npm - NOT yet published (the package name `flue-bridge` is a placeholder):
# pi install npm:flue-bridge@1.0.0

# from git - repo github.com/JasonBorejszoMD/auxpi, package in bridge/
# (no v1 tag exists yet):
# pi install git:github.com/JasonBorejszoMD/auxpi@v1

# works today - try it for one invocation without adding it to settings:
pi -e ./path/to/this/package
```

The package carries the `pi-package` keyword and loads its extension from
`extensions/fluebridge.ts` via the `pi` manifest in `package.json`.

## Commands

| Command | Action |
|---|---|
| `/pibridge` | Show this session's ID and its evidence directory. |
| `/pibridge pair <run-dir>` | Bind this session to a run folder explicitly; writes `<run-dir>/pibridge-session.json` with the session ID, evidence dir and pairing time. |
| `/context` | Show context-window usage and session token totals. |

The command is still named `pibridge` in v1.0.0; renaming it to `/fluebridge`
is planned together with the installed-copy migration.

## Configuration

The evidence home is resolved in this order:

1. `PI_BRIDGE_HOME` environment variable.
2. `<agent-dir>/pibridge.json` - `{"home": "/path/to/home"}`.
3. `<agent-dir>/pibridge`.

`<agent-dir>` is `PI_CODING_AGENT_DIR` when set, otherwise `~/.pi/agent`.

## Evidence layout

Per session, under `<home>/sessions/<YYYYMMDD-HHMMSS>_<session-id>/`:

| File | Contents |
|---|---|
| `meta.json` | Session ID, cwd, session file, model, runtime info, bridge version. |
| `events.jsonl` | Lifecycle events, one JSON object per line. |
| `session-file.txt` | Path of Pi's canonical session JSONL. |
| `session.jsonl` | Copy of the canonical session file at shutdown. |
| `summary.json` | Counts, models used, SHA-256 hashes, shutdown reason. |
| `DONE` | Marker written last; absent while a session is open. |

`<home>/latest-session.json` is a convenience pointer only - binding never uses
it.

Recorded events: `session_start`, `message_end`, `model_select`,
`tool_execution_end`, `turn_end`, `agent_settled`, `session_shutdown`.

## Publishing across the communities

There are **two separate bridge packages**, each published separately:

| Publishes to | Package | Home project |
|---|---|---|
| Pi community | the Pi bridge (this package, `flue-bridge`) | `AuxPi/bridge/` |
| Hermes community | the Hermes gateway bridge | `AuxHermes/bridge/` |
| Flue community | **both bridges, published separately** | from their own projects |

So the Flue community gets two publishings (the Pi bridge and the Hermes
bridge, each its own package), while the Pi and Hermes communities get one
each. The bridges' code is completely different on each side - they are not
one package shared across communities.

A separate Flue-side package, the sandbox layer
(`AuxFlue/sandbox/`), may also be published to the Flue community; it is not a
bridge.

Install paths:

- **Pi** - `pi install npm:flue-bridge`.
- **Hermes** - npm install of the gateway bridge; it is an external client
  tool, not a Hermes core plugin (Hermes plugins are Python and stay out of core).
- **Flue** - npm install of each bridge package into a Flue project (both are
  ordinary npm packages consumed by Flue apps).

## Privacy and safety

- Everything stays local. No network calls, no uploads.
- Evidence contains the full session content, unredacted by design - protect
  the evidence home like the transcripts themselves.
- The extension never throws into a session: every handler is wrapped
  defensively.

## PI-Desktop plugin

`desktop-plugin/` holds the companion PI-Desktop plugin (`local.fluebridge`,
v0.2.0). It mirrors session evidence into `<workspace>/.pibridge/` as
`<timestamp>_<session-id>.{meta,events}.jsonl`, with a summary carrying
SHA-256 hashes on unload. Permissions: `session.read.all`, `fs.read`,
`fs.write`, scoped to `.pibridge/**` and `.pibridge-*` inside the workspace.

Install (known workaround): the desktop import dialog could not select the
plugin - every option was grayed out - so the plugin was installed manually:

1. copy `desktop-plugin/` to `~/.pi-desktop/plugins/installed/local.fluebridge/`;
2. add its entry to `~/.pi-desktop/plugins/registry.json` (source `local`);
3. restart PI-Desktop.

This is a PI-Desktop UX defect (reported upstream separately), not a defect of
the plugin.

## Development

- Load-test: `pi -ne -e . --offline --help`
- Functional check: `PI_BRIDGE_HOME=/tmp/bt pi -ne -e . --no-session --offline -p '/pibridge'`

## FAQ

**Why is my evidence directory empty?** The session must have started with
the extension loaded; check `PI_BRIDGE_HOME` / `pibridge.json` resolution.

**Can I move the evidence home later?** Yes - point `PI_BRIDGE_HOME` or
`pibridge.json` at the new location; existing session folders are plain
directories.

**Does it record tool output?** Yes - `tool_execution_end` events, plus the
canonical session copy at shutdown holds everything Pi recorded.

## Status

Working source tree, not yet a finished community release. Open items:

- [x] LICENSE: Apache-2.0 (decided 2026-12-07).
- [ ] npm name availability (`flue-bridge` is a placeholder).
- [ ] Desktop-plugin install story.
- [ ] Version tags (`v1.0.0`).
- [ ] Publish + announce (owner does the posting).

## License

Apache-2.0. See `LICENSE`.
