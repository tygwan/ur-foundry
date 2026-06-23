#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { appendJsonl, resolveProjectRoot, resolveStateDir } from "../src/utils.mjs";
import { redactEvent } from "../src/redact.mjs";

try {
  const input = readFileSync(0, "utf8");
  if (!input.trim()) process.exit(0);
  const projectRoot = resolveProjectRoot(process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const stateDir = resolveStateDir(projectRoot);
  const pointer = join(stateDir, "active-task");
  if (!existsSync(pointer)) process.exit(0);
  const taskId = readFileSync(pointer, "utf8").trim();
  const taskDir = join(stateDir, "active", taskId);
  if (!existsSync(join(taskDir, "task.json"))) process.exit(0);
  const event = redactEvent(JSON.parse(input));
  appendJsonl(join(taskDir, "raw.jsonl"), {
    captured_at: new Date().toISOString(),
    event,
  });
} catch {
  // Observability must never break the agent loop.
}
