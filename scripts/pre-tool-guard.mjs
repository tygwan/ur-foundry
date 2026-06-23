#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { TaskService, looksMutating } from "../src/task-service.mjs";
import { resolveProjectRoot } from "../src/utils.mjs";

function getPath(input) {
  return (
    input.tool_input?.file_path ||
    input.tool_input?.path ||
    input.args?.file_path ||
    input.args?.path ||
    null
  );
}

function getCommand(input) {
  return input.tool_input?.command || input.args?.cmd || input.args?.command || null;
}

try {
  const input = JSON.parse(readFileSync(0, "utf8") || "{}");
  const tool = input.tool_name || input.tool || "unknown";
  const command = getCommand(input);
  const isShell = /bash|exec_command/i.test(tool);
  if (isShell && !looksMutating(command)) process.exit(0);

  const projectRoot = resolveProjectRoot(process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const service = new TaskService(projectRoot);
  const result = service.guard({ tool, path: getPath(input), command });
  service.dispose();
  if (!result.allowed) {
    process.stderr.write(`UR Foundry blocked ${tool}: ${result.reason}\n`);
    process.exit(2);
  }
} catch (error) {
  process.stderr.write(`UR Foundry guard error: ${error.message}\n`);
  process.exit(2);
}
