# UR Foundry

UR Foundry turns an incomplete **User Request** into an approved, traceable,
verified development task. It is a task runtime for Claude Code and Codex, not
another repository-wide instruction dump.

## Why

Coding agents can produce weak designs when the user lacks the specialist
vocabulary needed to ask the right questions. Adding every lesson to
`AGENTS.md` or `CLAUDE.md` eventually makes every session slower and harder to
reason about.

UR Foundry keeps the permanent instruction surface small and stores detail in
task-scoped packets:

```text
request
  → repository-grounded intake
  → cross-stack impact map
  → recommended task contract
  → approved plan
  → guarded implementation
  → contrarian verification
  → immutable result + searchable index
```

Every task follows the same states. Low-risk work uses short artifacts; risky
cross-stack work activates additional domain and contrarian review.

## Core properties

- No task history is appended to `AGENTS.md` or `CLAUDE.md`.
- Source writes are blocked until the contract and plan are explicitly
  approved.
- Approved scope is enforced for direct edit/write tools.
- Raw prompts and tool events are retained locally, redacted for known secret
  shapes, compressed on close, and excluded from Git and normal retrieval.
- Markdown task packets are the source of truth.
- SQLite is a rebuildable metadata/search index.
- Practice Packs load only relevant questions and checks: at most four packs
  and twelve checks per task.
- Claude Code and Codex can resume the same task directory.

## Required quality dependencies

UR Foundry intentionally does not copy or reinterpret these projects.

### Ponytail

Required on both hosts, minimum validated version `4.8.1`.

Claude Code:

```text
/plugin marketplace add DietrichGebert/ponytail
/plugin install ponytail@ponytail
```

Codex:

```bash
codex plugin marketplace add DietrichGebert/ponytail
codex plugin add ponytail@ponytail
```

### Karpathy Guidelines

Claude Code uses the upstream plugin:

```text
/plugin marketplace add multica-ai/andrej-karpathy-skills
/plugin install andrej-karpathy-skills@karpathy-skills
```

The upstream project does not currently publish a Codex plugin manifest.
Codex uses the same pinned upstream skill:

```bash
mkdir -p ~/.codex/skills/karpathy-guidelines
curl -fsSL \
  https://raw.githubusercontent.com/multica-ai/andrej-karpathy-skills/2c606141936f1eeef17fa3043a72095b4765b9c2/skills/karpathy-guidelines/SKILL.md \
  -o ~/.codex/skills/karpathy-guidelines/SKILL.md
```

Preflight verifies the pinned SHA-256. Set
`URF_ALLOW_DEPENDENCY_DRIFT=1` only when intentionally testing a newer
upstream revision.

## Install

### Claude Code

After publishing the repository:

```text
/plugin marketplace add tygwan/ur-foundry
/plugin install ur-foundry@ur-foundry
```

Use:

```text
/ur-foundry:task Add offline-first sync to this mobile app
```

### Codex

```bash
codex plugin marketplace add tygwan/ur-foundry
codex plugin add ur-foundry@ur-foundry
```

Start a new thread, trust the plugin hooks, then invoke:

```text
@ur-foundry Add offline-first sync to this mobile app
```

### Local development

The CLI has no npm dependencies and requires Node.js 22.5 or newer:

```bash
node --disable-warning=ExperimentalWarning bin/urf.mjs init
node --disable-warning=ExperimentalWarning bin/urf.mjs preflight --host codex
node --disable-warning=ExperimentalWarning bin/urf.mjs start \
  "Add offline-first sync" --host codex
```

## Task storage

The entire directory is Git-ignored.

```text
.ur-foundry/
├── active/<task-id>/
├── tasks/<year>/<task-id>/
├── wiki/project/
├── practices/
├── archive/raw/<year>/<task-id>.jsonl.gz
├── dependencies.lock.json
└── index/ur-foundry.db
```

A task packet contains:

- `task.json`
- `intake.md`
- `impact.md`
- `contract.md`
- `plan.md`
- `verification.md`
- `result.md`
- `events.jsonl`
- `archive.json` after close

`events.jsonl` records state transitions. Raw host events live separately and
are compressed on close.

## State machine

```text
intake
→ impact_mapped
→ contract_pending
→ planned
→ approved
→ implementing
→ verifying
→ compiled
→ closed
```

Any non-terminal task may become `blocked`. A scope change returns the task to
`contract_pending`; implementation cannot resume until the updated contract
and plan are approved again.

Useful CLI commands:

```bash
urf status
urf inspect <task-id>
urf search "authentication migration"
urf index rebuild
urf practice match --areas security-privacy,database
```

## Practice Packs

Practice Packs are an LLM-oriented lint layer. A pack declares:

- activation conditions
- questions that must be answered
- repository evidence to inspect
- pre/post implementation checks
- failure patterns and exceptions
- source tasks, confidence, and last verification date

One task is not enough to create global practice. Promotion requires two
independent source tasks or explicit user approval:

```bash
urf practice promote mobile-offline \
  --title "Mobile offline synchronization" \
  --areas compatibility,database \
  --tasks URF-...,URF-...
```

Bundled baselines cover change safety, authentication, data migrations, API
compatibility, UI accessibility, and deployment rollback.

## Security and retention

- `.ur-foundry/` is excluded from Git.
- Directories use `0700` and files use `0600` where supported.
- Secret-shaped keys and common token patterns are redacted before raw events
  are appended.
- Raw records are retained indefinitely by default, gzip-compressed at task
  close, and protected with a SHA-256 manifest.
- Raw records are not included in SQLite search.

Plaintext local retention is the v1 default. Teams requiring encrypted-at-rest
storage should place the project on an encrypted volume; application-level
encryption is intentionally deferred.

## Development

```bash
npm test
npm run check
python3 ~/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py .
claude plugin validate . --strict
```

Tests cover task transitions, approval gating, scope enforcement, archive
creation, index rebuild, Practice Pack limits, dependency capability locks,
and event redaction.
