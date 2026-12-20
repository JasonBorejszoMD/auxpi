<p align="center">
  <img src="assets/auxilium-logo.png" alt="Auxilium Nanotech" width="140"><br>
  <strong>Auxilium Nanotech</strong>
</p>

# AuxPi

**The Pi side of the AuxFlue agent fabric.** AuxFlue is the harness that creates
isolated sandboxes and runs Pi and Hermes agent sessions inside them; AuxPi is
the Pi integration that ships in its own repository, so Pi and Flue can drive
each other in both directions.

> Part of the AuxFlue family - see [AuxFlue](https://github.com/JasonBorejszoMD/auxflue)
> for the framework itself, its sandbox isolation, authority model and
> qualification suites.

> AuxFlue is Auxilium's harness built on the [Flue](https://github.com/withastro/flue)
> framework - not a replacement for it. Flue provides the agent/sandbox
> foundation; AuxFlue adds our isolation layer, authority model, bridges and
> qualification suites on top.

## What is in here

- `bridge/` - **FlueBridge**, the Pi-side bridge: a Pi extension that mirrors each
  session's transcript, metadata and hashes to disk, keyed by the exact session
  ID, so a run can never attach to the wrong session. See `bridge/README.md`.

## Why FlueBridge exists

A sidecar that watches the session directory by modification time binds to
whatever file it sees written last. Start two sessions at once, or resume an old
one, and the evidence lands on the wrong run. FlueBridge binds by session ID
instead: the ID is the key, and `latest-session.json` is deliberately never used
for binding.

## Install

```bash
# from git - repo github.com/JasonBorejszoMD/auxpi, package in bridge/
# (no v1 tag exists yet):
# pi install git:github.com/JasonBorejszoMD/auxpi@v1

# try it for one invocation without adding it to settings:
pi -e ./bridge
```

## Commands

| Command | Action |
|---|---|
| `/pibridge` | Show this session's ID and its evidence directory. |
| `/pibridge pair <run-dir>` | Bind this session to a run folder explicitly; writes `<run-dir>/pibridge-session.json` with the session ID, evidence dir and pairing time. |

## Configuration

The evidence home is resolved in this order:

1. `PI_BRIDGE_HOME` environment variable.
2. `<agent-dir>/pibridge.json` - `{"home": "/path/to/home"}`.
3. `<agent-dir>/pibridge`.

`<agent-dir>` is `PI_CODING_AGENT_DIR` when set, otherwise `~/.pi/agent`.

## Requirements

- The Pi coding agent (`@earendil-works/pi-coding-agent`, supplied by the host).
- Node.js as required by your Pi installation.

All orchestration and model testing was done via KoboldCpp, with the added
OpenCode GO provider and KoboldCpp's built-in engine used to load the offline
models. Vision testing was not included; vision-based tests will be added soon.

## Where this fits

```text
AuxFlue  - the harness: sandboxes, bridges, authority, qualification
  ├── AuxPi     - Pi side:    FlueBridge evidence recorder   (this repository)
  └── AuxHermes - Hermes side: gateway bridge and delegate tool
```

- [AuxFlue](https://github.com/JasonBorejszoMD/auxflue) - the framework.
- [AuxHermes](https://github.com/JasonBorejszoMD/auxhermes) - the Hermes side.

## Built with SubQ Savant

This project is developed with SubQ Savant as part of the AuxFlue agent
fabric.

> This GitHub release - from the Flue side, the Pi side and the Hermes side - is
> posted in the spirit of the SubQ Savant competition.
