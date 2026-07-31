import type { AvailabilityPolicy } from "./types";
import { isAgentMode } from "./evaluate";
import { isValidISODate, isValidTimezone, isWeekday, parseHHMM } from "./time";

/**
 * Maximum length of a `closedMessage`, at the policy level and per rule.
 * Exported so the FE editor can cap its input against the same source of
 * truth instead of hard-coding a number that could drift.
 */
export const MAX_CLOSED_MESSAGE = 500;

/** Shared check for policy- and rule-level `closedMessage`. Absent is fine;
 * present must be a string within MAX_CLOSED_MESSAGE. */
function closedMessageProblems(value: unknown, where: string): string[] {
  if (value === undefined) return [];
  if (typeof value !== "string") return [`${where} must be a string`];
  if (value.length > MAX_CLOSED_MESSAGE) {
    return [`${where} must be at most ${MAX_CLOSED_MESSAGE} characters`];
  }
  return [];
}

/**
 * Human-readable problems with a policy document (empty array = valid).
 * Used by kori at write time; lives here so validation rules and evaluation
 * rules can't drift apart.
 */
export function validatePolicy(policy: AvailabilityPolicy): string[] {
  const problems: string[] = [];
  if (!policy || typeof policy !== "object") return ["policy must be an object"];

  if (!isValidTimezone(policy.timezone)) {
    problems.push(`timezone "${policy.timezone}" is not a valid IANA timezone`);
  }
  if (!isAgentMode(policy.defaultMode)) {
    problems.push(`defaultMode "${policy.defaultMode}" is not a valid agent mode`);
  }
  problems.push(...closedMessageProblems(policy.closedMessage, "closedMessage"));
  if (!Array.isArray(policy.rules)) {
    problems.push("rules must be an array");
    return problems;
  }

  const seenIds = new Set<string>();
  policy.rules.forEach((rule, i) => {
    const where = `rules[${i}]`;
    if (!rule || typeof rule !== "object") {
      problems.push(`${where} must be an object`);
      return;
    }
    if (typeof rule.id !== "string" || rule.id.length === 0) {
      problems.push(`${where}.id must be a non-empty string`);
    } else if (seenIds.has(rule.id)) {
      problems.push(`${where}.id "${rule.id}" is duplicated`);
    } else {
      seenIds.add(rule.id);
    }
    if (typeof rule.enabled !== "boolean") {
      problems.push(`${where}.enabled must be a boolean`);
    }
    if (typeof rule.priority !== "number" || !isFinite(rule.priority)) {
      problems.push(`${where}.priority must be a finite number`);
    }
    if (!isAgentMode(rule.mode)) {
      problems.push(`${where}.mode "${rule.mode}" is not a valid agent mode`);
    }
    if (rule.options) {
      problems.push(
        ...closedMessageProblems(rule.options.closedMessage, `${where}.options.closedMessage`)
      );
    }

    const match = rule.match;
    if (!match || typeof match !== "object") {
      problems.push(`${where}.match must be an object`);
      return;
    }
    if (match.kind === "weekly") {
      if (!Array.isArray(match.days) || match.days.length === 0) {
        problems.push(`${where}.match.days must be a non-empty array of weekdays`);
      } else {
        for (const day of match.days) {
          if (!isWeekday(day)) problems.push(`${where}.match.days contains unknown weekday "${day}"`);
        }
      }
      if (parseHHMM(match.start) === null) {
        problems.push(`${where}.match.start "${match.start}" is not a valid HH:MM time`);
      }
      if (parseHHMM(match.end) === null) {
        problems.push(`${where}.match.end "${match.end}" is not a valid HH:MM time`);
      }
    } else if (match.kind === "dates") {
      if (!Array.isArray(match.dates)) {
        problems.push(`${where}.match.dates must be an array`);
      } else {
        for (const date of match.dates) {
          if (!isValidISODate(date)) {
            problems.push(`${where}.match.dates contains "${date}" which is not a valid YYYY-MM-DD date`);
          }
        }
      }
    } else {
      problems.push(`${where}.match.kind "${(match as { kind?: unknown }).kind}" is unknown`);
    }
  });

  return problems;
}
