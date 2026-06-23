import { createReadStream, existsSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { createGzip } from "node:zlib";
import { basename, join, relative, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import {
  ARTIFACT_NAMES,
  IMPLEMENTATION_STATES,
  REQUIRED_ARTIFACTS,
  SCHEMA_VERSION,
  STATES,
  TRANSITIONS,
} from "./constants.mjs";
import { mapImpact, renderImpactMarkdown } from "./impact.mjs";
import { IndexStore } from "./index-store.mjs";
import { matchPracticePacks } from "./practices.mjs";
import { runPreflight } from "./preflight.mjs";
import {
  appendJsonl,
  ensureDir,
  fileHasSubstance,
  makeTaskId,
  normalizeRepoPath,
  nowIso,
  readJson,
  resolveStateDir,
  sha256File,
  slugify,
  writeJson,
  writeSecure,
} from "./utils.mjs";

function artifactTemplate(name, task) {
  const titles = {
    intake: "Intake",
    contract: "Task contract",
    plan: "Implementation plan",
    verification: "Verification",
    result: "Result",
  };
  if (name === "intake") {
    return `# Intake

## User request

${task.request}

## Confirmed intent

TODO

## Discoverable facts

TODO

## Questions requiring user intent

TODO
`;
  }
  return `# ${titles[name]}

TODO
`;
}

export class TaskService {
  constructor(projectRoot, options = {}) {
    this.projectRoot = resolve(projectRoot);
    this.stateDir = resolveStateDir(this.projectRoot);
    this.pluginRoot = options.pluginRoot || resolve(new URL("..", import.meta.url).pathname);
    this.index = null;
  }

  initProject() {
    for (const dir of [
      this.stateDir,
      join(this.stateDir, "active"),
      join(this.stateDir, "tasks"),
      join(this.stateDir, "wiki", "project"),
      join(this.stateDir, "practices"),
      join(this.stateDir, "archive", "raw"),
      join(this.stateDir, "index"),
    ]) {
      ensureDir(dir);
    }
    const gitignore = join(this.projectRoot, ".gitignore");
    const current = existsSync(gitignore) ? readFileSync(gitignore, "utf8") : "";
    if (!current.split(/\r?\n/).includes(".ur-foundry/")) {
      writeSecure(gitignore, `${current.replace(/\s*$/, "")}${current.trim() ? "\n" : ""}.ur-foundry/\n`);
    }
    this.getIndex().rebuild(this.stateDir);
    return { project_root: this.projectRoot, state_dir: this.stateDir };
  }

  getIndex() {
    if (!this.index) this.index = new IndexStore(this.stateDir);
    return this.index;
  }

  dispose() {
    this.index?.close();
    this.index = null;
  }

  activeTaskId() {
    const path = join(this.stateDir, "active-task");
    return existsSync(path) ? readFileSync(path, "utf8").trim() : null;
  }

  locateTask(id = this.activeTaskId()) {
    if (!id) throw new Error("No active task. Start one with `urf start <request>`.");
    const active = join(this.stateDir, "active", id);
    if (existsSync(join(active, "task.json"))) return active;
    const archiveRoot = join(this.stateDir, "tasks");
    if (existsSync(archiveRoot)) {
      for (const year of readdirSync(archiveRoot)) {
        const candidate = join(archiveRoot, year, id);
        if (existsSync(join(candidate, "task.json"))) return candidate;
      }
    }
    throw new Error(`Task not found: ${id}`);
  }

  loadTask(id) {
    const taskDir = this.locateTask(id);
    return { taskDir, task: readJson(join(taskDir, "task.json")) };
  }

  saveTask(taskDir, task) {
    task.updated_at = nowIso();
    writeJson(join(taskDir, "task.json"), task);
    this.getIndex().upsert(task, taskDir);
  }

  log(taskDir, type, data = {}) {
    appendJsonl(join(taskDir, "events.jsonl"), { ts: nowIso(), type, ...data });
  }

  start({ request, host, skipPreflight = false, allowParallel = false }) {
    if (!request?.trim()) throw new Error("Task request is required.");
    this.initProject();
    if (!allowParallel && this.activeTaskId()) {
      throw new Error(`Task ${this.activeTaskId()} is already active. Close it or pass --parallel.`);
    }
    if (!skipPreflight) {
      const preflight = runPreflight({ host, stateDir: this.stateDir });
      if (!preflight.ready) {
        const error = new Error("Required quality dependencies are missing or incompatible.");
        error.preflight = preflight;
        throw error;
      }
    }

    const impact = mapImpact(request, this.projectRoot);
    const matched = matchPracticePacks({
      areas: impact.areas,
      request,
      projectRoot: this.projectRoot,
    });
    const id = makeTaskId(request);
    const title = request.trim().split(/\r?\n/)[0].slice(0, 100);
    const taskDir = join(this.stateDir, "active", id);
    ensureDir(taskDir);
    const task = {
      schema_version: SCHEMA_VERSION,
      id,
      title,
      slug: slugify(title),
      request: request.trim(),
      status: "intake",
      blocked_from: null,
      risk: impact.risk,
      impact_areas: impact.areas,
      practice_packs: matched.packs.map((pack) => pack.id),
      practice_checks: matched.checks,
      scope_paths: [],
      links: [],
      host,
      approvals: [],
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    writeJson(join(taskDir, "task.json"), task);
    writeSecure(join(taskDir, "intake.md"), artifactTemplate("intake", task));
    writeSecure(join(taskDir, "impact.md"), renderImpactMarkdown(impact, matched.packs));
    for (const name of ["contract", "plan", "verification", "result"]) {
      writeSecure(join(taskDir, `${name}.md`), artifactTemplate(name, task));
    }
    writeSecure(join(taskDir, "events.jsonl"), "");
    writeSecure(join(taskDir, "raw.jsonl"), "");
    writeSecure(join(this.stateDir, "active-task"), `${id}\n`);
    this.log(taskDir, "task_started", {
      status: task.status,
      host,
      risk: task.risk,
      impact_areas: task.impact_areas,
    });
    this.saveTask(taskDir, task);
    return { task, taskDir };
  }

  setArtifact(id, name, content) {
    if (!ARTIFACT_NAMES.includes(name)) throw new Error(`Unsupported artifact: ${name}`);
    const { taskDir, task } = this.loadTask(id);
    if (task.status === "closed") throw new Error("Closed tasks are immutable.");
    writeSecure(join(taskDir, `${name}.md`), content.endsWith("\n") ? content : `${content}\n`);
    this.log(taskDir, "artifact_updated", { artifact: `${name}.md` });
    this.saveTask(taskDir, task);
    return task;
  }

  setScope(id, paths) {
    const { taskDir, task } = this.loadTask(id);
    if (task.status === "closed") throw new Error("Closed tasks are immutable.");
    task.scope_paths = [...new Set(paths.map((path) => normalizeRepoPath(this.projectRoot, path)))];
    this.log(taskDir, "scope_updated", { scope_paths: task.scope_paths });
    this.saveTask(taskDir, task);
    return task;
  }

  addLink(id, type, url) {
    const { taskDir, task } = this.loadTask(id);
    if (!url) throw new Error("Link URL is required.");
    task.links.push({ type, url });
    this.log(taskDir, "link_added", { link_type: type, url });
    this.saveTask(taskDir, task);
    return task;
  }

  assertArtifacts(taskDir, target) {
    for (const artifact of REQUIRED_ARTIFACTS[target] || []) {
      if (!fileHasSubstance(join(taskDir, artifact))) {
        throw new Error(`Cannot enter ${target}: ${artifact} is missing substantive content.`);
      }
    }
  }

  transition(id, target, note = "") {
    if (!STATES.includes(target)) throw new Error(`Unknown state: ${target}`);
    const { taskDir, task } = this.loadTask(id);
    if (target === "approved") throw new Error("Use `urf approve` for explicit approval.");
    if (target === "closed") throw new Error("Use `urf close` to finalize and archive the task.");
    if (target === "blocked") return this.block(id, note || "No reason provided");
    if (!(TRANSITIONS[task.status] || []).includes(target)) {
      throw new Error(`Illegal transition: ${task.status} -> ${target}`);
    }
    this.assertArtifacts(taskDir, target);
    const from = task.status;
    task.status = target;
    this.log(taskDir, "state_changed", { from, to: target, note });
    this.saveTask(taskDir, task);
    return task;
  }

  approve(id, by, note = "") {
    const { taskDir, task } = this.loadTask(id);
    if (task.status !== "planned") throw new Error(`Approval requires planned state, got ${task.status}.`);
    this.assertArtifacts(taskDir, "approved");
    task.approvals.push({ by: by || "user", at: nowIso(), note });
    const from = task.status;
    task.status = "approved";
    this.log(taskDir, "state_changed", { from, to: "approved", approved_by: by || "user", note });
    this.saveTask(taskDir, task);
    return task;
  }

  block(id, reason) {
    const { taskDir, task } = this.loadTask(id);
    if (["blocked", "closed"].includes(task.status)) throw new Error(`Cannot block task in ${task.status}.`);
    task.blocked_from = task.status;
    task.status = "blocked";
    this.log(taskDir, "task_blocked", { from: task.blocked_from, reason });
    this.saveTask(taskDir, task);
    return task;
  }

  resume(id) {
    const { taskDir, task } = this.loadTask(id);
    if (task.status !== "blocked" || !task.blocked_from) throw new Error("Task is not resumable.");
    const target = task.blocked_from;
    task.status = target;
    task.blocked_from = null;
    this.log(taskDir, "task_resumed", { to: target });
    this.saveTask(taskDir, task);
    return task;
  }

  reopen(id, reason) {
    const { taskDir, task } = this.loadTask(id);
    if (task.status === "closed") throw new Error("Closed tasks are immutable; start a follow-up task.");
    const from = task.status;
    task.status = "contract_pending";
    task.blocked_from = null;
    this.log(taskDir, "scope_reopened", { from, to: "contract_pending", reason });
    this.saveTask(taskDir, task);
    return task;
  }

  guard({ tool, path, command }) {
    const id = this.activeTaskId();
    if (!id) return { allowed: false, reason: "No active UR Foundry task." };
    const { task } = this.loadTask(id);
    if (!IMPLEMENTATION_STATES.has(task.status)) {
      return { allowed: false, reason: `Task ${id} is ${task.status}; explicit approval and implementation state are required.` };
    }
    if (path && task.scope_paths.length) {
      const repoPath = normalizeRepoPath(this.projectRoot, path);
      const insideScope = task.scope_paths.some(
        (scope) => repoPath === scope || repoPath.startsWith(`${scope.replace(/\/$/, "")}/`),
      );
      if (!insideScope && !repoPath.startsWith(".ur-foundry/")) {
        return {
          allowed: false,
          reason: `${repoPath} is outside approved scope. Reopen the contract before editing it.`,
        };
      }
    }
    if (command && task.status === "verifying" && looksMutating(command)) {
      return { allowed: false, reason: "Mutating shell commands are blocked during verification." };
    }
    return { allowed: true, task_id: id, status: task.status, tool };
  }

  async close(id) {
    const { taskDir, task } = this.loadTask(id);
    if (task.status !== "compiled") throw new Error(`Close requires compiled state, got ${task.status}.`);
    this.assertArtifacts(taskDir, "closed");
    const from = task.status;
    task.status = "closed";
    this.log(taskDir, "state_changed", { from, to: "closed" });
    this.saveTask(taskDir, task);

    const year = task.created_at.slice(0, 4);
    const archiveDir = join(this.stateDir, "archive", "raw", year);
    ensureDir(archiveDir);
    const rawPath = join(taskDir, "raw.jsonl");
    const gzipPath = join(archiveDir, `${task.id}.jsonl.gz`);
    await pipeline(createReadStream(rawPath), createGzip({ level: 9 }), await import("node:fs").then((fs) => fs.createWriteStream(gzipPath, { mode: 0o600 })));
    const archive = {
      task_id: task.id,
      archived_at: nowIso(),
      path: relative(this.projectRoot, gzipPath).replaceAll("\\", "/"),
      sha256: sha256File(gzipPath),
    };
    writeJson(join(taskDir, "archive.json"), archive);
    rmSync(rawPath);

    const finalDir = join(this.stateDir, "tasks", year, task.id);
    ensureDir(join(this.stateDir, "tasks", year));
    renameSync(taskDir, finalDir);
    const pointer = join(this.stateDir, "active-task");
    if (existsSync(pointer) && readFileSync(pointer, "utf8").trim() === task.id) rmSync(pointer);
    this.getIndex().upsert(task, finalDir);
    return { task, taskDir: finalDir, archive };
  }

  search(query, limit = 20) {
    return this.getIndex().search(query, limit);
  }

  rebuildIndex() {
    return this.getIndex().rebuild(this.stateDir);
  }
}

const SAFE_VERIFICATION_COMMAND = /^(npm|pnpm|yarn)\s+(run\s+)?(test|lint|typecheck|check|build)\b|^(pytest|cargo\s+test|go\s+test|git\s+(status|diff|show|log)|rg|grep|sed\s+-n|cat|ls|find|wc)\b/i;
const MUTATING_SHELL = /(^|[;&|]\s*)(rm|mv|cp|touch|mkdir|sed\s+-i|perl\s+-i|python|node|npm|pnpm|yarn|git\s+(add|commit|push|reset|checkout|switch|merge|rebase|clean)|terraform\s+apply|kubectl\s+(apply|delete|scale)|wrangler\s+deploy)\b|>|>>/i;

export function looksMutating(command) {
  const normalized = String(command || "").trim();
  if (SAFE_VERIFICATION_COMMAND.test(normalized)) return false;
  return MUTATING_SHELL.test(normalized);
}
