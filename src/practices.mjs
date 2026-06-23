import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureDir, nowIso, readJson, resolveGlobalHome, writeJson } from "./utils.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

function loadDirectory(root) {
  if (!existsSync(root)) return [];
  const packs = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = entry.isDirectory() ? join(root, entry.name, "practice.json") : join(root, entry.name);
    if (existsSync(path) && path.endsWith(".json")) {
      packs.push(readJson(path));
    }
  }
  return packs;
}

export function loadPracticePacks(projectRoot) {
  const bundled = loadDirectory(join(ROOT, "practices"));
  const global = loadDirectory(join(resolveGlobalHome(), "practices"));
  const project = loadDirectory(join(projectRoot, ".ur-foundry", "practices"));
  const merged = new Map();
  for (const pack of [...bundled, ...global, ...project]) {
    if (pack.status !== "inactive") merged.set(pack.id, pack);
  }
  return [...merged.values()];
}

export function matchPracticePacks({ areas, request, projectRoot, maxPacks = 4, maxChecks = 12 }) {
  const corpus = request.toLowerCase();
  const scored = loadPracticePacks(projectRoot)
    .map((pack) => {
      const areaHits = (pack.activation_conditions?.areas || []).filter((area) => areas.includes(area)).length;
      const keywordHits = (pack.activation_conditions?.keywords || []).filter((keyword) =>
        corpus.includes(keyword.toLowerCase()),
      ).length;
      return { ...pack, score: areaHits * 3 + keywordHits };
    })
    .filter((pack) => pack.score > 0 || pack.id === "change-safety")
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, maxPacks);

  const seen = new Set();
  const checks = [];
  for (const pack of scored) {
    for (const check of [...(pack.pre_implementation_checks || []), ...(pack.post_implementation_checks || [])]) {
      const normalized = check.toLowerCase();
      if (!seen.has(normalized) && checks.length < maxChecks) {
        seen.add(normalized);
        checks.push({ practice_id: pack.id, check });
      }
    }
  }
  return { packs: scored, checks };
}

export function promotePractice({
  id,
  title,
  supportedStacks = [],
  areas = [],
  keywords = [],
  questions = [],
  preChecks = [],
  postChecks = [],
  sourceTasks = [],
  approved = false,
}) {
  const uniqueSources = [...new Set(sourceTasks)];
  if (!approved && uniqueSources.length < 2) {
    throw new Error("Practice promotion requires explicit approval or evidence from two independent tasks.");
  }
  const root = join(resolveGlobalHome(), "practices", id);
  ensureDir(root);
  const path = join(root, "practice.json");
  const existing = existsSync(path) ? readJson(path) : {};
  const merge = (left = [], right = []) => [...new Set([...left, ...right])];
  const practice = {
    id,
    version: existing.version || "0.1.0",
    title,
    supported_stacks: merge(existing.supported_stacks, supportedStacks),
    activation_conditions: {
      areas: merge(existing.activation_conditions?.areas, areas),
      keywords: merge(existing.activation_conditions?.keywords, keywords),
    },
    questions: merge(existing.questions, questions),
    repository_evidence: existing.repository_evidence || [],
    pre_implementation_checks: merge(existing.pre_implementation_checks, preChecks),
    post_implementation_checks: merge(existing.post_implementation_checks, postChecks),
    failure_patterns: existing.failure_patterns || [],
    exceptions: existing.exceptions || [],
    source_tasks: merge(existing.source_tasks, uniqueSources),
    confidence: approved ? "user-approved" : "repeated",
    last_verified_at: nowIso(),
    status: "active",
  };
  writeJson(path, practice);
  return { path, practice };
}

export function renderPracticeSummary(match) {
  return {
    packs: match.packs.map(({ score, ...pack }) => ({
      id: pack.id,
      title: pack.title,
      score,
      questions: pack.questions,
    })),
    checks: match.checks,
  };
}
