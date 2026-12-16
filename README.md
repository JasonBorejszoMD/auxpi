<p align="center">
  <img src="assets/auxilium-logo.png" alt="Auxilium Nanotech" width="140"><br>
  <strong>Auxilium Nanotech</strong>
</p>

# AuxPi

Auxilium's Pi integration: the Pi-side plugin that runs the Pi coding agent
alongside the Flue harness.

- `bridge/` - FlueBridge, the Pi->Flue bridge: session-bound evidence recorder
  for the Pi coding agent. It mirrors each session's transcript, metadata and
  hashes to disk, keyed by the exact session ID, so a run can never attach to the
  wrong session. See `bridge/README.md`.

All orchestration testing and model testing was done via KoboldCpp, with the added
OpenCode GO provider and KoboldCpp's built-in engine used to load the offline
models.
Vision testing was not included; vision-based tests will be added soon.

## Built with SubQ Savant

This project is developed with SubQ Savant as part of the AuxFlue agent
fabric.

> This GitHub release - from the Flue side, the Pi side and the Hermes side - is
> posted in the spirit of the SubQ Savant competition.
