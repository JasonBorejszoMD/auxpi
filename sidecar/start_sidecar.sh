#!/usr/bin/env bash
set -euo pipefail
ROOT=/home/growstore/Documents/Backfill/output/.flue-stage1
if [ "$#" -lt 1 ]; then echo 'Usage: start_sidecar.sh <evidence-run-id>' >&2; exit 2; fi
export RUN_ID=$1
export RUN_DIR="${RUN_ROOT:-$ROOT/evidence}/$RUN_ID"
export PROFILE=${PROFILE:-$RUN_ID}
mkdir -p "$RUN_DIR"
cd "$ROOT"
source /home/growstore/.pi/agent/opencode-env.sh
PI_SESSION_DIR=${PI_SESSION_DIR:-$HOME/.pi/agent/sessions/--home-growstore-Documents-Backfill-output-.flue-stage1--}
export PI_SESSION_DIR
python3 tools/pi_sidecar.py "$RUN_ID" "$RUN_DIR" --session-dir "$PI_SESSION_DIR" --latest >"$RUN_DIR/sidecar.stdout.log" 2>&1 &
SIDECAR_PID=$!
python3 /srv/auxilium/projects/AuxAgent/flue-harness/tools/gpu_telemetry.py "$RUN_DIR" --interval 5 >"$RUN_DIR/gpu-sampler.log" 2>&1 &
GPU_PID=$!
cleanup() {
  for pid in "$SIDECAR_PID" "$GPU_PID"; do
    if kill -0 "$pid" 2>/dev/null; then kill -TERM "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  python3 tools/pi_run_summary.py "$RUN_DIR" | tee "$RUN_DIR/summary.stdout.json" || true
  printf 'Evidence: %s\n' "$RUN_DIR"
}
trap cleanup EXIT
printf 'Sidecar active. Create/use the Pi Desktop session now. Ctrl-C here when finished.\n'
printf 'Session watch: %s\nEvidence: %s\n' "$PI_SESSION_DIR" "$RUN_DIR"
while true; do sleep 5; done
