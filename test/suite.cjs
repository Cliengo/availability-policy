"use strict";
// Shared test suite, run against BOTH builds (dist/index.cjs via require,
// dist/index.js via import) by cjs.test.cjs and esm.test.mjs.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const vectors = require("./vectors.json");

module.exports = function runSuite(lib, label) {
  const { evaluatePolicy, ruleMatches, localParts, isValidTimezone, validatePolicy } = lib;

  test(`[${label}] vectors.json contract`, async (t) => {
    for (const v of vectors) {
      await t.test(v.name, () => {
        const result = evaluatePolicy(v.policy, new Date(v.nowISO));
        assert.equal(result.mode, v.expectedMode);
        assert.equal(result.rule ? result.rule.id : null, v.expectedRuleId);
      });
    }
  });

  test(`[${label}] evaluatePolicy returns the winning rule by reference`, () => {
    const policy = {
      timezone: "UTC",
      defaultMode: "active",
      rules: [
        {
          id: "always",
          enabled: true,
          priority: 1,
          mode: "disabled",
          match: { kind: "weekly", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], start: "00:00", end: "00:00" },
        },
      ],
    };
    const result = evaluatePolicy(policy, new Date("2026-06-10T12:00:00Z"));
    assert.equal(result.rule, policy.rules[0]);
  });

  test(`[${label}] evaluatePolicy defaults \`now\` to the current instant`, () => {
    // Deterministic regardless of the wall clock: no rules, so the answer is
    // always defaultMode.
    const result = evaluatePolicy({ timezone: "UTC", defaultMode: "human_handoff", rules: [] });
    assert.deepEqual(result, { mode: "human_handoff", rule: null });
  });

  test(`[${label}] localParts`, () => {
    assert.deepEqual(localParts("Asia/Kolkata", new Date("2026-06-09T19:30:00Z")), {
      weekday: "wed",
      date: "2026-06-10",
      minutes: 60,
    });
    // Local midnight: ICU renders hour "24"; must normalize to minute 0 of
    // the starting day.
    assert.deepEqual(localParts("Europe/Madrid", new Date("2026-06-09T22:00:00Z")), {
      weekday: "wed",
      date: "2026-06-10",
      minutes: 0,
    });
    assert.deepEqual(localParts("America/Argentina/Buenos_Aires", new Date("2026-06-10T01:00:00Z")), {
      weekday: "tue",
      date: "2026-06-09",
      minutes: 22 * 60,
    });
    assert.throws(() => localParts("Mars/Olympus_Mons", new Date("2026-06-10T01:00:00Z")));
  });

  test(`[${label}] isValidTimezone`, () => {
    assert.equal(isValidTimezone("America/Argentina/Buenos_Aires"), true);
    assert.equal(isValidTimezone("UTC"), true);
    assert.equal(isValidTimezone("Mars/Olympus_Mons"), false);
    assert.equal(isValidTimezone("-3:00"), false);
    assert.equal(isValidTimezone(""), false);
    assert.equal(isValidTimezone(undefined), false);
  });

  test(`[${label}] ruleMatches`, () => {
    const rule = {
      id: "work",
      enabled: true,
      priority: 10,
      mode: "active",
      match: { kind: "weekly", days: ["wed"], start: "09:00", end: "18:00" },
    };
    assert.equal(ruleMatches(rule, "America/Argentina/Buenos_Aires", new Date("2026-06-10T15:00:00Z")), true);
    assert.equal(ruleMatches(rule, "America/Argentina/Buenos_Aires", new Date("2026-06-10T21:00:00Z")), false);
    // Never throws: bad timezone, bad rule.
    assert.equal(ruleMatches(rule, "Mars/Olympus_Mons", new Date()), false);
    assert.equal(ruleMatches(null, "UTC", new Date()), false);
    assert.equal(ruleMatches({}, "UTC", new Date()), false);
  });

  test(`[${label}] validatePolicy accepts a well-formed policy`, () => {
    assert.deepEqual(
      validatePolicy({
        chatbotId: "cb-1",
        companyId: "co-1",
        websiteId: "ws-1",
        timezone: "America/Argentina/Buenos_Aires",
        defaultMode: "active",
        rules: [
          {
            id: "work",
            label: "Horario laboral",
            enabled: true,
            priority: 10,
            mode: "human_handoff",
            match: { kind: "weekly", days: ["mon", "tue", "wed", "thu", "fri"], start: "09:00", end: "18:00" },
          },
          {
            id: "feriados",
            label: "Feriados",
            enabled: true,
            priority: 100,
            mode: "offline_script",
            match: { kind: "dates", dates: ["2026-05-25", "2026-06-20"] },
          },
        ],
      }),
      []
    );
  });

  test(`[${label}] validatePolicy reports every problem`, () => {
    const problems = validatePolicy({
      timezone: "-3:00",
      defaultMode: "open",
      rules: [
        { id: "a", enabled: true, priority: 1, mode: "active",
          match: { kind: "weekly", days: [], start: "9:00", end: "24:00" } },
        { id: "a", enabled: "yes", priority: "high", mode: "muted",
          match: { kind: "weekly", days: ["monday"], start: "09:00", end: "18:00" } },
        { id: "b", enabled: true, priority: 1, mode: "active",
          match: { kind: "lunar" } },
        { id: "c", enabled: true, priority: 1, mode: "active",
          match: { kind: "dates", dates: ["2026-02-30", "junk"] } },
        null,
      ],
    });
    const expectSubstring = (s) =>
      assert.ok(problems.some((p) => p.includes(s)), `expected a problem containing ${JSON.stringify(s)} in ${JSON.stringify(problems, null, 2)}`);
    expectSubstring('timezone "-3:00"');
    expectSubstring('defaultMode "open"');
    expectSubstring("rules[0].match.days must be a non-empty array");
    expectSubstring('rules[0].match.start "9:00"');
    expectSubstring('rules[0].match.end "24:00"');
    expectSubstring('rules[1].id "a" is duplicated');
    expectSubstring("rules[1].enabled must be a boolean");
    expectSubstring("rules[1].priority must be a finite number");
    expectSubstring('rules[1].mode "muted"');
    expectSubstring('unknown weekday "monday"');
    expectSubstring('rules[2].match.kind "lunar" is unknown');
    expectSubstring('"2026-02-30" which is not a valid YYYY-MM-DD date');
    expectSubstring('"junk" which is not a valid YYYY-MM-DD date');
    expectSubstring("rules[4] must be an object");
  });

  test(`[${label}] validatePolicy on non-object input`, () => {
    assert.deepEqual(validatePolicy(null), ["policy must be an object"]);
    assert.deepEqual(validatePolicy(undefined), ["policy must be an object"]);
  });
};
