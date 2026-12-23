/**
 * Context stats extension for the SATOR project.
 *
 * Exposes the live context-window usage and the session's token totals:
 * - tool `context_stats`  - the agent can consult it at any time
 * - command `/context`    - the owner can check it in the TUI
 *
 * Automatic compaction is controlled separately by
 * `.pi/settings.json` → `compaction.enabled`.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

interface UsageLike {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
  totalTokens?: number;
  cost?: { total?: number };
}

interface Snapshot {
  context: {
    available: boolean;
    tokens: number | null;
    contextWindow: number | null;
    percent: number | null;
    remainingTokens: number | null;
  };
  session: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    totalTokens: number;
    cost: number;
    cacheHitRate: number | null;
    modelCalls: number;
  };
}

function isUsage(value: unknown): value is UsageLike {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as UsageLike).input === "number" &&
    typeof (value as UsageLike).output === "number"
  );
}

function snapshot(ctx: ExtensionContext): Snapshot {
  const usage = ctx.getContextUsage();
  const tokens = usage?.tokens ?? null;

  const session = {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 0,
    cost: 0,
    cacheHitRate: null as number | null,
    modelCalls: 0,
  };

  for (const entry of ctx.sessionManager.getEntries() as any[]) {
    const candidates: unknown[] = [];
    if (entry?.usage) candidates.push(entry.usage);
    if (entry?.message?.usage) {
      candidates.push(entry.message.usage);
      if (entry.message.role === "assistant") session.modelCalls += 1;
    }
    for (const u of candidates) {
      if (!isUsage(u)) continue;
      session.input += u.input;
      session.output += u.output;
      session.cacheRead += u.cacheRead ?? 0;
      session.cacheWrite += u.cacheWrite ?? 0;
      session.totalTokens += u.totalTokens ?? u.input + u.output;
      session.cost += u.cost?.total ?? 0;
    }
  }
  if (session.input > 0) session.cacheHitRate = (session.cacheRead / session.input) * 100;

  return {
    context: {
      available: !!usage,
      tokens,
      contextWindow: usage?.contextWindow ?? null,
      percent: usage?.percent ?? null,
      remainingTokens:
        usage && tokens !== null ? Math.max(0, usage.contextWindow - tokens) : null,
    },
    session,
  };
}

function format(s: Snapshot): string {
  const c = s.context;
  const contextLine = !c.available
    ? "context: unavailable (before the first model response, or right after compaction)"
    : c.tokens === null
      ? `context: unknown of ${c.contextWindow} tokens (right after compaction?)`
      : `context: ${c.tokens} / ${c.contextWindow} tokens${c.percent === null ? "" : ` (${c.percent.toFixed(1)}%)`}, ${c.remainingTokens} remaining`;

  const t = s.session;
  const hit = t.cacheHitRate === null ? "n/a" : `${t.cacheHitRate.toFixed(1)}%`;
  const sessionLine =
    `session: in ${t.input} out ${t.output} cacheRead ${t.cacheRead} cacheWrite ${t.cacheWrite} ` +
    `total ${t.totalTokens} cost $${t.cost.toFixed(4)} cacheHit ${hit} calls ${t.modelCalls}`;

  return `${contextLine}\n${sessionLine}`;
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "context_stats",
    label: "Context stats",
    description:
      "Report live context-window usage (tokens used, window, percent, remaining) and session token " +
      "totals (input, output, cache read/write, cost, cache hit rate, model calls). " +
      "Use before long runs or when deciding whether to compact.",
    parameters: Type.Object({}),
    async execute(_toolCallId, _params, _signal, _onUpdate, ctx) {
      const s = snapshot(ctx);
      return {
        content: [{ type: "text", text: format(s) }],
        details: s,
      };
    },
  });

  pi.registerCommand("context", {
    description: "Show context-window usage and session token totals",
    handler: async (_args, ctx) => {
      ctx.ui.notify(format(snapshot(ctx)), "info");
    },
  });
}
