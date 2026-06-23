---
name: ur-foundry
description: Use for every development task that should turn an incomplete request into a grounded impact map, recommended decision, approved task contract, implementation plan, guarded implementation, independent verification, and traceable result. Also use to resume or inspect an existing UR Foundry task.
version: 0.1.0
---

# UR Foundry

UR Foundry is the task runtime. It stores detail under `.ur-foundry/`; never
append task history or domain playbooks to `AGENTS.md` or `CLAUDE.md`.

## Required dependencies

Before starting a task, run:

```bash
node --disable-warning=ExperimentalWarning "${CLAUDE_PLUGIN_ROOT}/bin/urf.mjs" preflight --host <claude|codex>
```

Stop if Ponytail or Karpathy Guidelines are unavailable. Claude uses the
upstream Karpathy plugin; Codex uses the same upstream `SKILL.md`.

## Workflow

Every task follows the same states. Depth varies; states do not.

1. **Start**
   - Run `urf start "<request>" --host <host>`.
   - Reuse the returned task ID for every command.
2. **Intake**
   - Inspect the repository before asking questions.
   - Separate discoverable facts from product intent.
   - Update `intake.md` with confirmed intent, facts, and only questions that
     require user judgment.
3. **Impact map**
   - Validate the generated impact areas and activated Practice Packs.
   - Check product, UI/UX, frontend, backend/API, database, security/privacy,
     infrastructure/operations, performance, compatibility, tests/docs.
   - Run `urf advance <id> impact_mapped`, then
     `urf advance <id> contract_pending`.
4. **Task contract**
   - Write scope, explicit non-scope, assumptions, decisions, success criteria,
     rollback expectations, and affected paths to `contract.md`.
   - Register paths with `urf scope <id> <path...>`.
5. **Plan**
   - Apply Karpathy Guidelines: expose assumptions, choose the simplest
     defensible design, keep the plan goal-driven.
   - For standard/deep tasks, use the role prompts in `references/roles/`.
   - Write one recommendation, rejected alternatives, implementation steps,
     verification, and regret mode to `plan.md`.
   - Run `urf advance <id> planned`.
6. **Approval**
   - Present the contract and plan to the user.
   - Only explicit approval permits `urf approve <id> --by user`.
   - Run `urf begin <id>` before any source edit.
7. **Implementation**
   - Apply Ponytail after understanding the problem: reuse existing code,
     platform, standard library, and installed dependencies before adding code.
   - Stay inside registered scope. If scope changes, run
     `urf reopen <id> --reason "..."` and re-plan.
8. **Verification**
   - Run `urf verify <id>`.
   - No source mutation is allowed in this state.
   - Use an isolated contrarian review for standard/deep tasks. The reviewer
     receives only the contract, plan recommendation, diff, and checks.
   - Write evidence to `verification.md` and behavior/results to `result.md`.
9. **Compile and close**
   - Run `urf compile <id>`, then `urf close <id>`.
   - The detailed raw stream is compressed and checksummed; the task packet
     becomes immutable and searchable.
   - Propose a Practice Pack update only for repeated evidence from two
     independent tasks or explicit user approval.

## Adaptive review budget

- **Lite:** primary agent + matched Practice Pack checks.
- **Standard:** at most two relevant domain reviewers + contrarian reviewer.
- **Deep:** at most four domain reviewers + contrarian reviewer + rollback
  analysis.

Never run every specialist by default. Route by the impact map and cap loaded
Practice Packs at four and checks at twelve.

## CLI reference

Run `node "${CLAUDE_PLUGIN_ROOT}/bin/urf.mjs" help` for commands. When the
host does not expose `CLAUDE_PLUGIN_ROOT`, resolve the installed plugin root
once and use its absolute `bin/urf.mjs` path.
