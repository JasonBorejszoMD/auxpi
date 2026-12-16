#!/usr/bin/env bash
set -euo pipefail
ROOT=/home/growstore/Documents/Backfill/output/.flue-stage1
if [ "$#" -lt 1 ]; then echo 'Usage: start_pi_run.sh <run-id> [pi arguments...]' >&2; exit 2; fi
RUN_ID=$1; shift
export RUN_ID
export RUN_DIR="${RUN_ROOT:-$ROOT/evidence}/$RUN_ID"
export PROFILE=${PROFILE:-$RUN_ID}
mkdir -p "$RUN_DIR"
cd "$ROOT"
export ROOT
source /home/growstore/.pi/agent/opencode-env.sh
ENCODED=$(python3 -c 'import os; print("--"+os.environ["ROOT"].strip("/").replace("/","-")+"--")' 2>/dev/null || true)
if [ -z "$ENCODED" ]; then ENCODED=$(python3 -c 'print("--home-growstore-Documents-Backfill-output-.flue-stage1--")'); fi
PI_SESSION_DIR=${PI_SESSION_DIR:-$HOME/.pi/agent/sessions/$ENCODED}
export PI_SESSION_DIR
python3 tools/pi_sidecar.py "$RUN_ID" "$RUN_DIR" --session-dir "$PI_SESSION_DIR" >"$RUN_DIR/sidecar.stdout.log" 2>&1 &
SIDECAR_PID=$!
python3 /srv/auxilium/projects/AuxAgent/flue-harness/tools/gpu_telemetry.py "$RUN_DIR" --interval 5 >"$RUN_DIR/gpu-sampler.log" 2>&1 &
GPU_PID=$!
cleanup() {
  for pid in "$SIDECAR_PID" "$GPU_PID"; do
    if kill -0 "$pid" 2>/dev/null; then kill -TERM "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
}
trap cleanup EXIT
set +e
pi --session-id "$RUN_ID" "$@"
STATUS=$?
set -e
cleanup
python3 tools/pi_run_summary.py "$RUN_DIR" | tee "$RUN_DIR/summary.stdout.json"
python3 - "$STATUS" <<'PYEND'
import json,os,pathlib,sys,datetime
p=pathlib.Path(os.environ['RUN_DIR'])/'metadata.json'
d={'run_id':os.environ['RUN_ID'],'cwd':os.environ['ROOT'],'session_dir':os.environ['PI_SESSION_DIR'],
   'ended_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exit_code':int(sys.argv[1])}
p.write_text(json.dumps(d,indent=2)+'\n')
PYEND
printf 'RUN_DIR=%s\nEXIT_CODE=%s\n' "$RUN_DIR" "$STATUS"
exit "$STATUS"
