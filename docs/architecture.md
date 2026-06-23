# Architecture

UR Foundry separates durable workflow mechanics from host-specific UX.

## Layers

1. `src/` and `bin/urf.mjs` implement the host-neutral task runtime.
2. `skills/` and `commands/` instruct Claude Code and Codex how to drive it.
3. `hooks/` enforce approval and capture task-local evidence.
4. `practices/` provides bounded, dynamically activated quality checks.

## Sources of truth

- Task Markdown and `task.json` are authoritative.
- `events.jsonl` is the state-transition audit trail.
- Raw host events are evidence only and are excluded from retrieval.
- SQLite is derived state and may be deleted and rebuilt.

## Host boundary

Claude Code and Codex use the same on-disk task packet. Host adapters must not
introduce host-specific task schemas. Host-specific behavior is limited to
plugin discovery, invocation syntax, and lifecycle event payload parsing.
