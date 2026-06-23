import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { TaskService } from "../src/task-service.mjs";
import { redactEvent } from "../src/redact.mjs";

test("event redaction removes known secret patterns and sensitive fields", () => {
  const root = mkdtempSync(join(tmpdir(), "urf-hook-"));
  process.env.URF_PROJECT_ROOT = root;
  process.env.URF_STATE_DIR = join(root, ".ur-foundry");
  process.env.URF_HOME = join(root, ".global-urf");
  process.env.URF_PONYTAIL_READY = "1";
  process.env.URF_KARPATHY_READY = "1";
  writeFileSync(join(root, "package.json"), "{}");
  const service = new TaskService(root);
  try {
    const { task } = service.start({ request: "Capture events", host: "claude" });
    const event = redactEvent({
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: {
        api_key: "sk-abcdefghijklmnop123456",
        command: "curl -H 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz'",
      },
    });
    const raw = JSON.stringify(event);
    assert.doesNotMatch(raw, /sk-abcdefghijklmnop123456/);
    assert.doesNotMatch(raw, /abcdefghijklmnopqrstuvwxyz/);
    assert.match(raw, /REDACTED/);
    assert.equal(task.status, "intake");
  } finally {
    service.dispose();
    for (const key of ["URF_PROJECT_ROOT", "URF_STATE_DIR", "URF_HOME", "URF_PONYTAIL_READY", "URF_KARPATHY_READY"]) {
      delete process.env[key];
    }
    rmSync(root, { recursive: true, force: true });
  }
});
