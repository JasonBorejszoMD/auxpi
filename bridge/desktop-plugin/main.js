/**
 * PiBridge for PI-Desktop (local.pibridge) - session-bound evidence recorder.
 *
 * Listens to session:turnEnded, rechecks the active session, reads new
 * messages through pi.session.listMessages and appends them to a per-session
 * evidence log under .pibridge/ using host APIs only (pi.fs), inside the
 * declared workspace scope.
 *
 * Paths are passed RELATIVE to the workspace root: the host resolves them
 * against the declared scope root and creates parent directories itself.
 */
const crypto = require("node:crypto");

const BRIDGE_VERSION = "0.2.0";
const MESSAGE_PAGE = 200;
const CONTENT_LIMIT = 200000;
const PREFIX = ".pibridge/";

let running = false;
let current = null; // { sessionId, fileBase, startedAt, events, messages, seen, models, pending }

function stamp(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function sha256(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

async function fileText(rel) {
  try { return await pi.fs.readText(rel); } catch { return ""; }
}

async function append(rel, line) {
  const prior = await fileText(rel);
  await pi.fs.writeText(rel, prior + line);
}

function emit(type, data) {
  if (!current) return null;
  current.events += 1;
  return JSON.stringify({ seq: current.events, at: new Date().toISOString(), type, ...data }) + "\n";
}

async function openSession(sessionId, modelKey, projectPath) {
  const startedAt = Date.now();
  current = {
    sessionId,
    fileBase: `${PREFIX}${stamp(new Date(startedAt))}_${sessionId}`,
    startedAt,
    events: 0,
    messages: 0,
    seen: new Set(),
    models: new Set(modelKey ? [String(modelKey)] : []),
  };
  const meta = {
    session_id: sessionId,
    project_path: projectPath || null,
    model_key: modelKey || null,
    started_at: new Date(startedAt).toISOString(),
    bridge_version: BRIDGE_VERSION,
    host: "pi-desktop",
    plugin: "local.pibridge",
  };
  await pi.fs.writeText(`${current.fileBase}.meta.json`, JSON.stringify(meta, null, 2) + "\n");
  const line = emit("session_start", { session_id: sessionId });
  if (line) await append(`${current.fileBase}.events.jsonl`, line);
}

async function closeSession(reason) {
  if (!current) return;
  const c = current;
  const line = emit("session_shutdown", { reason });
  if (line) await append(`${c.fileBase}.events.jsonl`, line);
  const eventsRel = `${c.fileBase}.events.jsonl`;
  const eventsText = await fileText(eventsRel);
  const summary = {
    session_id: c.sessionId,
    started_at: new Date(c.startedAt).toISOString(),
    ended_at: new Date().toISOString(),
    shutdown_reason: reason,
    events: c.events,
    messages: c.messages,
    models: [...c.models],
    events_path: eventsRel,
    events_sha256: sha256(eventsText),
    bridge_version: BRIDGE_VERSION,
    host: "pi-desktop",
  };
  await pi.fs.writeText(`${c.fileBase}.summary.json`, JSON.stringify(summary, null, 2) + "\n");
  current = null;
}

async function captureMessages(sessionId) {
  const res = await pi.session.listMessages({ sessionId, limit: MESSAGE_PAGE, order: "desc", contentLimit: CONTENT_LIMIT });
  const items = Array.isArray(res && res.items) ? res.items : [];
  const fresh = [];
  for (const item of items.slice().reverse()) {
    const id = String((item && (item.id || item.messageId)) || sha256(JSON.stringify(item)).slice(0, 16));
    if (current.seen.has(id)) continue;
    current.seen.add(id);
    fresh.push(item);
  }
  for (const item of fresh) {
    current.messages += 1;
    const m = item && item.message ? item.message : item;
    if (m && m.model) current.models.add(String(m.model));
    const line = emit("message", { message: item });
    if (line) await append(`${current.fileBase}.events.jsonl`, line);
  }
}

async function onSessionTurnEnded(payload) {
  if (!running) return;
  try {
    const sessionId = String(payload && payload.sessionId ? payload.sessionId : "");
    if (!sessionId) return;
    const active = await pi.session.getActive();
    const checked = await pi.session.getActive();
    if (!active || !checked || active.sessionId !== checked.sessionId || checked.sessionId !== sessionId) return;
    if (!current || current.sessionId !== sessionId) {
      if (current) await closeSession("replaced");
      await openSession(sessionId, checked.modelKey, checked.projectPath);
    }
    if (checked.modelKey) current.models.add(String(checked.modelKey));
    const line = emit("turn_ended", { turn_id: payload.turnId || null, reason: payload.reason || null });
    if (line) await append(`${current.fileBase}.events.jsonl`, line);
    await captureMessages(sessionId);
  } catch {
    // never break the host session
  }
}

async function onLoad() {
  running = true;
  try {
    pi.events.on("session:turnEnded", onSessionTurnEnded);
  } catch {
    running = false;
    throw new Error("PiBridge: this host does not expose pi.events");
  }
}

async function onUnload() {
  running = false;
  try { pi.events.off("session:turnEnded", onSessionTurnEnded); } catch {}
  try { await closeSession("unload"); } catch {}
}

module.exports = { onLoad, onUnload };
