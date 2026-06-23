import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { TaskService } from "../src/task-service.mjs";
import { matchPracticePacks, promotePractice } from "../src/practices.mjs";
import { runPreflight } from "../src/preflight.mjs";

function setup() {
  const root = mkdtempSync(join(tmpdir(), "urf-index-"));
  writeFileSync(join(root, "package.json"), "{}");
  process.env.URF_PROJECT_ROOT = root;
  process.env.URF_STATE_DIR = join(root, ".ur-foundry");
  process.env.URF_HOME = join(root, ".global-urf");
  process.env.URF_PONYTAIL_READY = "1";
  process.env.URF_KARPATHY_READY = "1";
  return root;
}

function teardown(root) {
  for (const key of ["URF_PROJECT_ROOT", "URF_STATE_DIR", "URF_HOME", "URF_PONYTAIL_READY", "URF_KARPATHY_READY"]) {
    delete process.env[key];
  }
  rmSync(root, { recursive: true, force: true });
}

test("practice matching is bounded and deduplicated", () => {
  const root = setup();
  try {
    const matched = matchPracticePacks({
      areas: ["security-privacy", "backend-api", "database", "infrastructure-operations", "tests-documentation"],
      request: "Migrate authentication sessions and deploy an API schema change",
      projectRoot: root,
    });
    assert.ok(matched.packs.length <= 4);
    assert.ok(matched.checks.length <= 12);
    assert.equal(new Set(matched.checks.map((item) => item.check.toLowerCase())).size, matched.checks.length);
  } finally {
    teardown(root);
  }
});

test("practice promotion requires repeated evidence or approval", () => {
  const root = setup();
  try {
    assert.throws(
      () => promotePractice({ id: "mobile-offline", title: "Mobile offline", sourceTasks: ["URF-1"] }),
      /two independent tasks/,
    );
    const result = promotePractice({
      id: "mobile-offline",
      title: "Mobile offline",
      areas: ["compatibility"],
      sourceTasks: ["URF-1", "URF-2"],
      preChecks: ["Define conflict resolution before implementation."],
    });
    assert.equal(result.practice.confidence, "repeated");
  } finally {
    teardown(root);
  }
});

test("dependency preflight writes a capability lock", () => {
  const root = setup();
  const service = new TaskService(root);
  try {
    service.initProject();
    const result = runPreflight({ host: "codex", stateDir: service.stateDir });
    assert.equal(result.ready, true);
    assert.equal(result.ponytail.ready, true);
    assert.equal(result.karpathy_guidelines.ready, true);
  } finally {
    service.dispose();
    teardown(root);
  }
});

test("SQLite index can be rebuilt from task manifests", () => {
  const root = setup();
  let service = new TaskService(root);
  try {
    const { task } = service.start({ request: "Document deployment rollback", host: "codex" });
    assert.equal(service.search("rollback")[0].id, task.id);
    service.dispose();
    service = new TaskService(root);
    assert.equal(service.rebuildIndex(), 1);
    assert.equal(service.search("deployment")[0].id, task.id);
  } finally {
    service.dispose();
    teardown(root);
  }
});
