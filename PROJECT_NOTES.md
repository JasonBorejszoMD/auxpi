# PROJECT_NOTES — AuxPi

Inbox and structure notes for the Pi project. Not authority. Rule: AuxMemory #1256.

## Structure

Pi is one product with several modes, kept in subfolders so they stay separate but co-located:

- `bridge/` — FlueBridge: session-bound evidence recorder, packaged as an installable
  `pi-package` (own git repo, README, publishing TODO).
- `sidecar/` — the retired sidecar-era tools (`start_sidecar.sh`, `pi_sidecar.py`,
  `pi_run_summary.py`, `start_pi_run.sh`), kept for reference only. RETIRED and replaced
  by FlueBridge (the bridge), which is session-ID bound instead of mtime-bound.
- `.agents/servers/` — MCP server definitions (pre-existing).

## Open items

- [ ] BUG (upstream, Pi Desktop): plugin import dialog shows every option grayed out and cannot select a plugin directory; workaround is manual install into `~/.pi-desktop/plugins/installed/` + `registry.json` entry. Pi-side only - not replicable from Flue or Hermes. Observed on Pi CLI 1.4.0 (release 1.4.0) and PI-Desktop 0.24.0 (owner-verified); may be version-specific, re-check after Pi upgrades.

- [ ] KoboldCpp launch passes the server password as a CLI argument (`--password`), visible in `ps`. Not a concern for the current trusted local test lane; replace with an env/file-based option before any context where local process visibility is a real risk.

- [ ] Decide whether sidecar/ stays or is archived to the 4TB once the bridge fully replaces it.
- [ ] New Pi modes get their own subfolder here rather than a second top-level project.
