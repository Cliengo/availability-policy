"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  MAX_CLOSED_MESSAGE: () => MAX_CLOSED_MESSAGE,
  WEEKDAYS: () => WEEKDAYS,
  evaluatePolicy: () => evaluatePolicy,
  isAgentMode: () => isAgentMode,
  isValidTimezone: () => isValidTimezone,
  localParts: () => localParts,
  ruleMatches: () => ruleMatches,
  validatePolicy: () => validatePolicy
});
module.exports = __toCommonJS(index_exports);

// src/time.ts
var WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
var WEEKDAY_SET = new Set(WEEKDAYS);
var PREV_DAY = {
  mon: "sun",
  tue: "mon",
  wed: "tue",
  thu: "wed",
  fri: "thu",
  sat: "fri",
  sun: "sat"
};
var formatters = /* @__PURE__ */ new Map();
function getFormatter(timeZone) {
  let fmt = formatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
    formatters.set(timeZone, fmt);
  }
  return fmt;
}
function localParts(tz, now) {
  const parts = getFormatter(tz).formatToParts(now);
  const v = {};
  for (const p of parts) v[p.type] = p.value;
  const hour = v.hour === "24" ? 0 : Number(v.hour);
  return {
    weekday: (v.weekday || "").slice(0, 3).toLowerCase(),
    date: `${v.year}-${v.month}-${v.day}`,
    minutes: hour * 60 + Number(v.minute)
  };
}
function isValidTimezone(tz) {
  if (typeof tz !== "string" || tz.length === 0) return false;
  try {
    getFormatter(tz);
    return true;
  } catch {
    return false;
  }
}
function prevDay(day) {
  return PREV_DAY[day];
}
function isWeekday(value) {
  return typeof value === "string" && WEEKDAY_SET.has(value);
}
var HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
function parseHHMM(value) {
  if (typeof value !== "string") return null;
  const m = HHMM_RE.exec(value);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}
var ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function isValidISODate(value) {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const d = /* @__PURE__ */ new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// src/evaluate.ts
var AGENT_MODES = /* @__PURE__ */ new Set(["active", "offline_script", "human_handoff", "disabled"]);
function isAgentMode(value) {
  return typeof value === "string" && AGENT_MODES.has(value);
}
function pickMessage(...candidates) {
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) return c;
  }
  return null;
}
function matcherMatches(match, parts) {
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
    const startedYesterday = days.indexOf(prevDay(parts.weekday)) !== -1;
    return startsToday && t >= s || startedYesterday && t < e;
  }
  if (match.kind === "dates") {
    const { dates } = match;
    return Array.isArray(dates) && dates.indexOf(parts.date) !== -1;
  }
  return false;
}
function ruleMatches(rule, tz, now) {
  if (!rule || typeof rule !== "object") return false;
  try {
    return matcherMatches(rule.match, localParts(tz, now));
  } catch {
    return false;
  }
}
function evaluatePolicy(policy, now = /* @__PURE__ */ new Date()) {
  const defaultMode = policy && policy.defaultMode;
  const fallback = {
    mode: defaultMode,
    rule: null,
    closedMessage: defaultMode === "disabled" ? pickMessage(policy && policy.closedMessage) : null
  };
  let parts;
  try {
    parts = localParts(policy.timezone, now);
  } catch {
    return fallback;
  }
  const rules = Array.isArray(policy.rules) ? policy.rules : [];
  let winner = null;
  let winnerPriority = -Infinity;
  for (const rule of rules) {
    if (!rule || typeof rule !== "object" || !rule.enabled) continue;
    if (!isAgentMode(rule.mode)) continue;
    if (!matcherMatches(rule.match, parts)) continue;
    const priority = typeof rule.priority === "number" && isFinite(rule.priority) ? rule.priority : -Infinity;
    if (winner === null || priority > winnerPriority) {
      winner = rule;
      winnerPriority = priority;
    }
  }
  if (!winner) return fallback;
  return {
    mode: winner.mode,
    rule: winner,
    closedMessage: winner.mode === "disabled" ? pickMessage(winner.options && winner.options.closedMessage, policy && policy.closedMessage) : null
  };
}

// src/validate.ts
var MAX_CLOSED_MESSAGE = 500;
function closedMessageProblems(value, where) {
  if (value === void 0) return [];
  if (typeof value !== "string") return [`${where} must be a string`];
  if (value.length > MAX_CLOSED_MESSAGE) {
    return [`${where} must be at most ${MAX_CLOSED_MESSAGE} characters`];
  }
  return [];
}
function validatePolicy(policy) {
  const problems = [];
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
  const seenIds = /* @__PURE__ */ new Set();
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
      problems.push(`${where}.match.kind "${match.kind}" is unknown`);
    }
  });
  return problems;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  MAX_CLOSED_MESSAGE,
  WEEKDAYS,
  evaluatePolicy,
  isAgentMode,
  isValidTimezone,
  localParts,
  ruleMatches,
  validatePolicy
});
//# sourceMappingURL=index.cjs.map