# @cliengo/availability-policy

Pure evaluator for chatbot **AvailabilityPolicy** documents. Answers one
question: *given a policy and an instant, what is the agent mode right now?*

```
AgentMode = "active" | "offline_script" | "human_handoff" | "disabled"
```

Nothing else lives here: mode *consequences* (what to do with each mode) live
in **ibb8**; persistence and write-time validation live in **kori**. This
package replaces `@cliengo/hours-configuration`, which is deprecated.

## Hard invariant: zero runtime dependencies

This package has **no runtime dependencies** and must stay that way. No
luxon, dayjs or date-fns — timezone math uses `Intl.DateTimeFormat` with the
`timeZone` option, available in every target runtime (ibb8's CJS/older Node,
kori's Node 20+ ESM, and browsers for the light-widget phase-2 bundle).

## Install

Consumed as a **git dependency with semver tags**, same flow as
`@cliengo/hours-configuration`:

```sh
yarn add "@cliengo/availability-policy@git+https://github.com/Cliengo/availability-policy.git#semver:~0.1.0"
# or over ssh:
yarn add "@cliengo/availability-policy@git+ssh://git@github.com/Cliengo/availability-policy.git#semver:~0.1.0"
```

The repo is public (like `hours-configuration-js`), so consumer CI/CD needs
no credentials to install it. Public ≠ open source: there is no license, all
rights reserved.

Dual build: CJS (`require`) and ESM (`import`) with TypeScript types, target
ES2019.

## Usage

```ts
import { evaluatePolicy } from "@cliengo/availability-policy";

const { mode, rule } = evaluatePolicy(policy);        // now = new Date()
const past = evaluatePolicy(policy, new Date(someInstant)); // deterministic
```

```js
// ibb8 (CommonJS)
const { evaluatePolicy } = require("@cliengo/availability-policy");
```

## API

```ts
evaluatePolicy(policy: AvailabilityPolicy, now?: Date): Evaluation
// Evaluation = { mode: AgentMode; rule: ScheduleRule | null;
//                closedMessage: string | null }
// rule is null when defaultMode applied.
// closedMessage is the resolved message to show the visitor: non-null only
// when mode === "disabled", taking the winning rule's options.closedMessage
// if set, else the policy-level closedMessage, else null. Consumers read this
// field instead of re-deriving the precedence.

ruleMatches(rule: ScheduleRule, tz: string, now: Date): boolean
// Single-rule probe for tests/UI previews. Never throws.

localParts(tz: string, now: Date): { weekday; date; minutes }
// Local weekday ("mon".."sun"), calendar date ("YYYY-MM-DD") and
// minutes-from-midnight (0..1439) in an IANA timezone.
// Throws RangeError on an invalid timezone.

isValidTimezone(tz: string): boolean
// Intl probe — kori uses this at write time.

validatePolicy(policy: AvailabilityPolicy): string[]
// Human-readable problems; empty array = valid. Lives here so validation
// and evaluation can never drift apart.

MAX_CLOSED_MESSAGE: number
// Max length of a closedMessage (policy- or rule-level). Import it to cap the
// editor input against the same source of truth validatePolicy enforces.
```

All types (`AvailabilityPolicy`, `ScheduleRule`, `Matcher`, `WeeklyWindow`,
`DateList`, `AgentMode`, `Weekday`, `Evaluation`) are exported — import them
instead of redeclaring.

## Evaluation semantics

- Among **enabled** rules whose matcher matches `now` in `policy.timezone`,
  the highest `priority` wins; ties go to the first rule in the array. No
  candidates → `{ mode: policy.defaultMode, rule: null }`.
- **Weekly windows** are end-exclusive: `start <= t < end`, so adjacent
  windows never double-match. If `end <= start` the window wraps past
  midnight, and `days` names the day the window *starts* — a `fri`
  `22:00`–`06:00` window matches Saturday 03:00. `00:00`–`00:00` wraps a
  full 24 h of each listed day.
- **Date lists** match the whole local calendar day (v1).
- **Closed message**: when the effective `mode` is `disabled`, the evaluator
  resolves `closedMessage` = winning rule's `options.closedMessage` ??
  policy-level `closedMessage` ?? `null`. It is `null` for every other mode.
  A non-string or empty value anywhere is treated as absent, never propagated.
- **Defensive by design**: a malformed rule (bad `HH:MM`, unknown `kind` or
  `mode`, non-array `days`/`dates`) never throws — it simply doesn't match.
  An invalid timezone degrades to `defaultMode`. Garbage in the document
  must not take the runtime down; kori prevents these states at write time
  with `validatePolicy`.
- Deterministic: nothing here reads the clock except the `now` default at
  the outermost API.

## Tests

`test/vectors.json` is the **contract**: an array of
`{ name, policy, nowISO, expectedMode, expectedRuleId }` cases covering DST
transitions (Europe/Madrid, America/Santiago), wrap-past-midnight windows,
end-exclusive boundaries, priority overlaps, half-hour timezones
(Asia/Kolkata) and malformed-document defensiveness. If evaluation logic is
ever ported elsewhere (widget inline, etc.), the vectors come along.

```sh
yarn test   # builds, then runs the suite against BOTH dist builds (CJS + ESM)
```

## Releasing

There is no npm registry — consumers resolve `#semver:` ranges against **git
tags** (bare `x.y.z`, no `v` prefix, matching `hours-configuration-js`).
Because of that, `dist/` is committed; CI fails if it drifts from `src/`.

1. Bump `version` in `package.json`.
2. `yarn test` (rebuilds `dist/`, runs the suite against both builds).
3. Commit (including `dist/`), then `git tag <x.y.z> && git push --follow-tags`.

Once ibb8 and light-widget are off `@cliengo/hours-configuration`, add a
deprecation notice there pointing here.
