import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DEPENDENCIES } from "./constants.mjs";
import { commandOutput, nowIso, semverAtLeast, sha256File, writeJson } from "./utils.mjs";

function extractVersion(text, name) {
  const patterns = [
    new RegExp(`${name}[^\\n]*?([0-9]+\\.[0-9]+\\.[0-9]+)`, "i"),
    new RegExp(`([0-9]+\\.[0-9]+\\.[0-9]+)[^\\n]*?${name}`, "i"),
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[1];
  }
  return null;
}

function detectPonytail(host) {
  if (process.env.URF_PONYTAIL_READY === "1") {
    return { ready: true, version: DEPENDENCIES.ponytail.minimumVersion, source: "environment override" };
  }
  const result =
    host === "claude"
      ? commandOutput("claude", ["plugin", "list"])
      : commandOutput("codex", ["plugin", "list"]);
  const present = /\bponytail(?:@ponytail)?\b/i.test(result.text) && /installed|enabled/i.test(result.text);
  const version = extractVersion(result.text, "ponytail");
  return {
    ready: present && (!version || semverAtLeast(version, DEPENDENCIES.ponytail.minimumVersion)),
    version,
    source: `${host} plugin registry`,
    detail: present ? null : "Ponytail is not installed and enabled.",
  };
}

function karpathyCandidates() {
  const home = process.env.HOME || process.env.USERPROFILE || "";
  const codexHome = process.env.CODEX_HOME || join(home, ".codex");
  return [
    process.env.URF_KARPATHY_SKILL,
    join(codexHome, "skills", "karpathy-guidelines", "SKILL.md"),
    join(home, ".agents", "skills", "karpathy-guidelines", "SKILL.md"),
  ].filter(Boolean).map(resolve);
}

function detectKarpathy(host) {
  if (process.env.URF_KARPATHY_READY === "1") {
    return { ready: true, source: "environment override", sha256: DEPENDENCIES.karpathy.sha256 };
  }
  if (host === "claude") {
    const result = commandOutput("claude", ["plugin", "list"]);
    const ready = /\bandrej-karpathy-skills(?:@karpathy-skills)?\b/i.test(result.text) && /installed|enabled/i.test(result.text);
    return {
      ready,
      source: "claude plugin registry",
      detail: ready ? null : "andrej-karpathy-skills is not installed and enabled.",
    };
  }

  for (const path of karpathyCandidates()) {
    if (!existsSync(path)) continue;
    const hash = sha256File(path);
    return {
      ready: hash === DEPENDENCIES.karpathy.sha256 || process.env.URF_ALLOW_DEPENDENCY_DRIFT === "1",
      source: path,
      sha256: hash,
      detail:
        hash === DEPENDENCIES.karpathy.sha256
          ? null
          : "Karpathy skill content differs from the pinned upstream revision.",
    };
  }
  return {
    ready: false,
    source: "codex skill path",
    detail: "karpathy-guidelines/SKILL.md was not found.",
  };
}

export function dependencyInstructions(host) {
  if (host === "claude") {
    return [
      "/plugin marketplace add DietrichGebert/ponytail",
      "/plugin install ponytail@ponytail",
      "/plugin marketplace add multica-ai/andrej-karpathy-skills",
      "/plugin install andrej-karpathy-skills@karpathy-skills",
    ];
  }
  const commit = DEPENDENCIES.karpathy.commit;
  return [
    "codex plugin marketplace add DietrichGebert/ponytail",
    "codex plugin add ponytail@ponytail",
    "mkdir -p ~/.codex/skills/karpathy-guidelines",
    `curl -fsSL https://raw.githubusercontent.com/multica-ai/andrej-karpathy-skills/${commit}/skills/karpathy-guidelines/SKILL.md -o ~/.codex/skills/karpathy-guidelines/SKILL.md`,
  ];
}

export function runPreflight({ host, stateDir, writeLock = true }) {
  if (!["claude", "codex"].includes(host)) throw new Error(`Unsupported host: ${host}`);
  const result = {
    schema_version: 1,
    checked_at: nowIso(),
    host,
    ponytail: detectPonytail(host),
    karpathy_guidelines: detectKarpathy(host),
  };
  result.ready = result.ponytail.ready && result.karpathy_guidelines.ready;
  result.install = result.ready ? [] : dependencyInstructions(host);
  if (writeLock) writeJson(join(stateDir, "dependencies.lock.json"), result);
  return result;
}
