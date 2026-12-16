<p align="center"><img src="assets/auxilium-logo.png" alt="Auxilium Nanotech" width="420"></p>

# AuxPi

Auxilium's Pi integration: the Pi-side plugin and sidecar tooling that run the
Pi coding agent alongside the Flue harness.

- `bridge/` - FlueBridge: session-bound evidence recorder for the Pi coding agent.
  It mirrors each session's transcript, metadata and hashes to disk, keyed by the
  exact session ID, so a run can never attach to the wrong session. See
  `bridge/README.md`.
- `sidecar/` - Pi run sidecar scripts: session mirror, run summaries and launchers.

> This GitHub release - from the Flue side, the Pi side and the Hermes side - is
> posted in the spirit of the SubQ Savant competition.
