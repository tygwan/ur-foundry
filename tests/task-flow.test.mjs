import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { TaskService } from "../src/task-service.mjs";

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), "urf-task-"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: { react: "19.0.0" } }));
  process.env.URF_PROJECT_ROOT = root;
  process.env.URF_STATE_DIR = join(root, ".ur-foundry");
  process.env.URF_HOME = join(root, ".global-urf");
  process.env.URF_PONYTAIL_READY = "1";
  process.env.URF_KARPATHY_READY = "1";
  return root;
}

function cleanup(root) {
  delete process.env.URF_PROJECT_ROOT;
  delete process.env.URF_STATE_DIR;
  delete process.env.URF_HOME;
  delete process.env.URF_PONYTAIL_READY;
  delete process.env.URF_KARPATHY_READY;
  rmSync(root, { recursive: true, force: true });
}

test("full task flow enforces approval, scope, verification, archive, and search", async () => {
  const root = sandbox();
  const service = new TaskService(root);
  try {
    const { task, taskDir } = service.start({
      request: "Add an accessible React login form backed by an API session",
      host: "codex",
    });
    assert.equal(task.status, "intake");
    assert.equal(service.guard({ tool: "Edit", path: "src/login.tsx" }).allowed, false);
    assert.match(readFileSync(join(root, ".gitignore"), "utf8"), /\.ur-foundry\//);
    assert.equal(existsSync(join(root, "AGENTS.md")), false);
    assert.equal(existsSync(join(root, "CLAUDE.md")), false);
    assert.throws(() => service.transition(task.id, "implementing"), /Illegal transition/);

    service.setArtifact(task.id, "intake", "# Intake\n\nIntent and repository facts are confirmed.");
    service.transition(task.id, "impact_mapped");
    service.transition(task.id, "contract_pending");
    service.setArtifact(
      task.id,
      "contract",
      "# Task contract\n\nScope: src/login.tsx and src/session.ts. Non-scope: unrelated navigation. Success: login and negative auth tests pass.",
    );
    service.setScope(task.id, ["src/login.tsx", "src/session.ts"]);
    service.setArtifact(
      task.id,
      "plan",
      "# Implementation plan\n\nReuse the existing form primitive, add the API session call, then verify keyboard and authorization failures.",
    );
    service.transition(task.id, "planned");
    service.approve(task.id, "user", "Approved contract and plan");
    service.transition(task.id, "implementing");

    assert.equal(service.guard({ tool: "Edit", path: "src/login.tsx" }).allowed, true);
    assert.equal(service.guard({ tool: "Edit", path: "src/unrelated.ts" }).allowed, false);

    service.transition(task.id, "verifying");
    assert.equal(service.guard({ tool: "Bash", command: "npm test" }).allowed, true);
    assert.equal(service.guard({ tool: "Bash", command: "rm -rf build" }).allowed, false);
    service.setArtifact(
      task.id,
      "verification",
      "# Verification\n\nFocused unit tests passed. Keyboard focus order and unauthorized API response were checked.",
    );
    service.setArtifact(
      task.id,
      "result",
      "# Result\n\nAccessible login behavior implemented within approved scope. No unresolved risks.",
    );
    service.transition(task.id, "compiled");
    writeFileSync(join(taskDir, "raw.jsonl"), '{"event":"sample"}\n');
    const closed = await service.close(task.id);
    assert.equal(closed.task.status, "closed");
    assert.equal(existsSync(closed.taskDir), true);
    assert.equal(existsSync(join(root, closed.archive.path)), true);
    assert.equal(service.activeTaskId(), null);

    const results = service.search("accessible login");
    assert.equal(results[0].id, task.id);
    assert.equal(results[0].status, "closed");
  } finally {
    service.dispose();
    cleanup(root);
  }
});

test("scope changes force a new contract approval", () => {
  const root = sandbox();
  const service = new TaskService(root);
  try {
    const { task } = service.start({
      request: "Update API response compatibility",
      host: "claude",
    });
    service.setArtifact(task.id, "intake", "# Intake\n\nThe API consumer set is identified.");
    service.transition(task.id, "impact_mapped");
    service.transition(task.id, "contract_pending");
    service.setArtifact(task.id, "contract", "# Contract\n\nChange only src/api.ts. Preserve old clients and response status.");
    service.setArtifact(task.id, "plan", "# Plan\n\nAdd the response field without removing or renaming existing fields.");
    service.transition(task.id, "planned");
    service.approve(task.id, "user");
    service.transition(task.id, "implementing");
    const reopened = service.reopen(task.id, "A generated client must also change.");
    assert.equal(reopened.status, "contract_pending");
    assert.equal(service.guard({ tool: "Edit", path: "src/api.ts" }).allowed, false);
  } finally {
    service.dispose();
    cleanup(root);
  }
});
