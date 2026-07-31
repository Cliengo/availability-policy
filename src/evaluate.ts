import type {
  AgentMode,
  AvailabilityPolicy,
  Evaluation,
  LocalParts,
  Matcher,
  ScheduleRule,
} from "./types";
import { localParts, parseHHMM, prevDay } from "./time";

const AGENT_MODES = new Set<string>(["active", "offline_script", "human_handoff", "disabled"]);

export function isAgentMode(value: unknown): value is AgentMode {
  return typeof value === "string" && AGENT_MODES.has(value);
}

/** First candidate that is a non-blank string, else null. Defensive: a
 * non-string, empty, or whitespace-only `closedMessage` in the document is
 * treated as absent rather than propagated as a blank message bubble. */
function pickMessage(...candidates: unknown[]): string | null {
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) return c;
  }
  return null;
}

/**
 * Pure matcher check against precomputed local parts. Fully defensive: any
 * malformed matcher (unknown kind, bad HH:MM, non-array days/dates) simply
 * doesn't match — garbage in the document must not take the runtime down.
 */
function matcherMatches(match: Matcher | undefined, parts: LocalParts): boolean {
  if (!match || typeof match !== "object") return false;

  if (match.kind === "weekly") {
    const { days } = match;
    if (!Array.isArray(days) || days.length === 0) return false;
    const s = parseHHMM(match.start);
    const e = parseHHMM(match.end);
    if (s === null || e === null) return false;
    const t = parts.minutes;
    const startsToday = days.indexOf(parts.weekday) !== -1;
    if (s < e) return startsToday && s <= t && t < e;
    // Wrapping window (end <= start): `days` names the day the window starts,
    // so the early-morning tail matches when *yesterday* is listed.
    // "00:00"–"00:00" wraps a full 24h.
    const startedYesterday = days.indexOf(prevDay(parts.weekday)) !== -1;
    return (startsToday && t >= s) || (startedYesterday && t < e);
  }

  if (match.kind === "dates") {
    const { dates } = match;
    return Array.isArray(dates) && dates.indexOf(parts.date) !== -1;
  }

  return false;
}

/** Exported for tests and UI previews. Never throws. */
export function ruleMatches(rule: ScheduleRule, tz: string, now: Date): boolean {
  if (!rule || typeof rule !== "object") return false;
  try {
    return matcherMatches(rule.match, localParts(tz, now));
  } catch {
    return false;
  }
}

/**
 * Main entry point: what is the agent mode at `now`?
 *
 * Among enabled rules whose matcher matches `now` in the policy timezone, the
 * highest priority wins (ties: first in the array). No candidates — or an
 * unevaluable policy (invalid timezone) — falls back to defaultMode. Rules
 * with an unknown mode are skipped so garbage never propagates downstream.
 */
export function evaluatePolicy(policy: AvailabilityPolicy, now: Date = new Date()): Evaluation {
  const defaultMode = policy && policy.defaultMode;
  const fallback: Evaluation = {
    mode: defaultMode,
    rule: null,
    closedMessage: defaultMode === "disabled" ? pickMessage(policy && policy.closedMessage) : null,
  };

  let parts: LocalParts;
  try {
    parts = localParts(policy.timezone, now);
  } catch {
    return fallback;
  }

  const rules = Array.isArray(policy.rules) ? policy.rules : [];
  let winner: ScheduleRule | null = null;
  let winnerPriority = -Infinity;
  for (const rule of rules) {
    if (!rule || typeof rule !== "object" || !rule.enabled) continue;
    if (!isAgentMode(rule.mode)) continue;
    if (!matcherMatches(rule.match, parts)) continue;
    const priority =
      typeof rule.priority === "number" && isFinite(rule.priority) ? rule.priority : -Infinity;
    if (winner === null || priority > winnerPriority) {
      winner = rule;
      winnerPriority = priority;
    }
  }

  if (!winner) return fallback;
  return {
    mode: winner.mode,
    rule: winner,
    closedMessage:
      winner.mode === "disabled"
        ? pickMessage(winner.options && winner.options.closedMessage, policy && policy.closedMessage)
        : null,
  };
}
