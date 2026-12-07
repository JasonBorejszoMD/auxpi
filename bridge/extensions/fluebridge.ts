/**
 * PiBridge - session-bound evidence recorder for Pi.
 *
 * Replaces the mtime-based sidecar watcher. Evidence is keyed by the exact
 * session ID, so a run can never attach to the wrong session.
 *
 * Evidence home resolution order:
 *   1. PI_BRIDGE_HOME environment variable
 *   2. <agent-dir>/pibridge.json  {"home": "/path/to/home"}
 *   3. <agent-dir>/pibridge       (agent-dir defaults to ~/.pi/agent)
 *
 * Layout, per session:
 *   <home>/sessions/<YYYYMMDD-HHMMSS>_<session-id>/
 *     meta.json         session id, cwd, session file, model, runtime info
 *     events.jsonl      lifecycle events: messages, tools, turns, settle
 *     session-file.txt  path of Pi's canonical session JSONL
 *     session.jsonl     copy of the canonical session file at shutdown
 *     summary.json      counts, models, hashes, shutdown reason
 *     DONE              marker written last (absent while a session is open)
 *   <home>/latest-session.json   convenience pointer (never used for binding)
 *
 * Commands inside Pi:
 *   /pibridge                show this session's id and evidence directory
 *   /pibridge pair <run>     write <run>/pibridge-session.json binding
 *                            this session to a run folder, explicitly.
 *
 * Never throws into the session: every handler is wrapped defensively.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as crypto from "node:crypto";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const DONE_MARKER = "DONE";
const BRIDGE_VERSION = "1.0.0";

function agentDir(): string {
  return process.env.PI_CODING_AGENT_DIR?.trim() || path.join(os.homedir(), ".pi", "agent");
}

function bridgeHome(): string {
  const fromEnv = process.env.PI_BRIDGE_HOME?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(agentDir(), "pibridge.json"), "utf8"));
    if (cfg && typeof cfg.home === "string" && cfg.home.trim()) return path.resolve(cfg.home.trim());
  } catch {
    /* no config file */
  }
  return path.join(agentDir(), "pibridge");
}

function joinProvider(provider?: string, id?: string): string | undefined {
  if (!id) return provider || undefined;
  if (!provider) return id;
  return id.startsWith(provider + "/") ? id : `${provider}/${id}`;
}

function modelLabel(ctx: ExtensionContext): string | undefined {
  const m = ctx.model as any;
  if (!m) return undefined;
  return joinProvider(m.provider ?? m.providerId, m.id ?? m.modelId ?? m.name);
}

function sha256File(p: string): string | undefined {
  try {
    return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
  } catch {
    return undefined;
  }
}

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
    `-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  );
}

interface Evidence {
  dir: string;
  sessionId: string;
  startedAt: string;
  fd: number;
  seq: number;
  messages: number;
  tools: number;
  models: Set<string>;
  lastStopReason?: string;
}

export default function pibridge(pi: ExtensionAPI) {
  let ev: Evidence | null = null;

  function emit(type: string, data: Record<string, unknown> = {}) {
    if (!ev) return;
    try {
      ev.seq += 1;
      const line = JSON.stringify({ seq: ev.seq, at: new Date().toISOString(), type, ...data });
      fs.writeSync(ev.fd, line + "\n");
    } catch {
      /* never break the session */
    }
  }

  function findOpenDir(sessionId: string): string | undefined {
    try {
      const root = path.join(bridgeHome(), "sessions");
      const matches = fs.readdirSync(root).filter((n) => n.endsWith("_" + sessionId)).sort();
      for (let i = matches.length - 1; i >= 0; i -= 1) {
        const d = path.join(root, matches[i]);
        if (!fs.existsSync(path.join(d, DONE_MARKER))) return d;
      }
    } catch {
      /* none */
    }
    return undefined;
  }

  function open(ctx: ExtensionContext, reason: string) {
    const sessionId = ctx.sessionManager.getSessionId();
    if (ev && ev.sessionId === sessionId) {
      emit("session_start", { reason, resumed: true });
      return;
    }
    if (ev) close("replaced", ctx);

    const existing = findOpenDir(sessionId);
    const dir = existing ?? path.join(bridgeHome(), "sessions", `${stamp(new Date())}_${sessionId}`);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const fd = fs.openSync(path.join(dir, "events.jsonl"), "a", 0o600);
    ev = {
      dir,
      sessionId,
      startedAt: new Date().toISOString(),
      fd,
      seq: 0,
      messages: 0,
      tools: 0,
      models: new Set<string>(),
    };

    const meta = {
      session_id: sessionId,
      cwd: ctx.cwd,
      session_file: ctx.sessionManager.getSessionFile() ?? null,
      model_at_start: modelLabel(ctx) ?? null,
      started_at: ev.startedAt,
      reason,
      resumed: Boolean(existing),
      bridge_version: BRIDGE_VERSION,
      node: process.version,
      platform: process.platform,
      pid: process.pid,
    };
    fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n", { mode: 0o600 });
    const sessionFile = ctx.sessionManager.getSessionFile();
    if (sessionFile) {
      fs.writeFileSync(path.join(dir, "session-file.txt"), sessionFile + "\n", { mode: 0o600 });
    }
    fs.writeFileSync(
      path.join(bridgeHome(), "latest-session.json"),
      JSON.stringify({ session_id: sessionId, evidence_dir: dir, at: new Date().toISOString() }, null, 2) + "\n",
      { mode: 0o600 },
    );
    emit("session_start", { reason, resumed: Boolean(existing) });
  }

  function close(reason: string, ctx?: ExtensionContext) {
    if (!ev) return;
    const e = ev;
    emit("session_shutdown", { reason });
    ev = null;
    try {
      fs.closeSync(e.fd);
    } catch {
      /* already closed */
    }

    let sessionCopy: string | undefined;
    const sessionFile = ctx?.sessionManager.getSessionFile();
    if (sessionFile && fs.existsSync(sessionFile)) {
      sessionCopy = path.join(e.dir, "session.jsonl");
      try {
        fs.copyFileSync(sessionFile, sessionCopy);
        fs.chmodSync(sessionCopy, 0o600);
      } catch {
        sessionCopy = undefined;
      }
    }

    const summary = {
      session_id: e.sessionId,
      started_at: e.startedAt,
      ended_at: new Date().toISOString(),
      shutdown_reason: reason,
      events: e.seq,
      messages: e.messages,
      tool_calls: e.tools,
      models: [...e.models],
      last_stop_reason: e.lastStopReason ?? null,
      events_sha256: sha256File(path.join(e.dir, "events.jsonl")),
      session_copy: sessionCopy ?? null,
      session_copy_sha256: sessionCopy ? sha256File(sessionCopy) : undefined,
      bridge_version: BRIDGE_VERSION,
    };
    fs.writeFileSync(path.join(e.dir, "summary.json"), JSON.stringify(summary, null, 2) + "\n", { mode: 0o600 });
    if (reason !== "reload") {
      fs.writeFileSync(path.join(e.dir, DONE_MARKER), summary.ended_at + "\n", { mode: 0o600 });
    }
  }

  pi.on("session_start", async (event, ctx) => {
    try {
      open(ctx, event.reason);
    } catch {
      /* never break the session */
    }
  });

  pi.on("session_shutdown", async (event, ctx) => {
    try {
      if (event.reason === "reload") {
        emit("session_reload", {});
        return;
      }
      close(event.reason, ctx);
    } catch {
      /* never break the session */
    }
  });

  pi.on("message_end", async (event) => {
    if (!ev) return;
    try {
      ev.messages += 1;
      const m: any = event.message ?? {};
      if (m.model) { const l = joinProvider(m.provider, m.model); if (l) ev.models.add(l); }
      if (m.stopReason) ev.lastStopReason = m.stopReason;
      emit("message", { message: m });
    } catch {
      /* never break the session */
    }
  });

  pi.on("model_select", async (event) => {
    try {
      const m: any = event;
      const label = joinProvider(m.provider, m.modelId ?? m.model);
      if (label) ev?.models.add(label);
      emit("model_select", { model: label || null });
    } catch {
      /* never break the session */
    }
  });

  pi.on("tool_execution_end", async (event) => {
    if (!ev) return;
    try {
      ev.tools += 1;
      emit("tool_end", {
        tool_name: event.toolName,
        tool_call_id: event.toolCallId,
        is_error: event.isError,
        duration_ms: event.durationMs ?? null,
      });
    } catch {
      /* never break the session */
    }
  });

  pi.on("turn_end", async () => {
    emit("turn_end", {});
  });

  pi.on("agent_settled", async () => {
    emit("agent_settled", {});
  });

  pi.registerCommand("pibridge", {
    description: "Show PiBridge evidence for this session, or '/pibridge pair <run-dir>' to bind it to a run folder",
    handler: async (args, ctx) => {
      try {
        if (!ev) {
          ctx.ui.notify("PiBridge: no evidence directory for this session", "warning");
          return;
        }
        const a = (args ?? "").trim();
        if (a.startsWith("pair ")) {
          const runDir = path.resolve(a.slice(5).trim());
          fs.mkdirSync(runDir, { recursive: true });
          const pointer = {
            session_id: ev.sessionId,
            evidence_dir: ev.dir,
            paired_at: new Date().toISOString(),
          };
          const target = path.join(runDir, "pibridge-session.json");
          fs.writeFileSync(target, JSON.stringify(pointer, null, 2) + "\n");
          ctx.ui.notify(`PiBridge: paired ${ev.sessionId} -> ${target}`, "info");
          return;
        }
        ctx.ui.notify(`PiBridge session ${ev.sessionId}\nEvidence: ${ev.dir}`, "info");
      } catch {
        /* never break the session */
      }
    },
  });
}
