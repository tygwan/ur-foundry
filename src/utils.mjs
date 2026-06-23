import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";

export function nowIso() {
  return new Date().toISOString();
}

export function resolveProjectRoot(start = process.cwd()) {
  if (process.env.URF_PROJECT_ROOT) return resolve(process.env.URF_PROJECT_ROOT);
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd: start,
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout.trim() : resolve(start);
}

export function resolveStateDir(projectRoot) {
  return process.env.URF_STATE_DIR
    ? resolve(process.env.URF_STATE_DIR)
    : join(projectRoot, ".ur-foundry");
}

export function resolveGlobalHome() {
  const home = process.env.URF_HOME || process.env.HOME || process.env.USERPROFILE;
  if (!home) throw new Error("Cannot resolve home directory. Set URF_HOME.");
  return process.env.URF_HOME ? resolve(home) : join(resolve(home), ".ur-foundry");
}

export function ensureDir(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  try {
    chmodSync(path, 0o700);
  } catch {
    // Best effort on filesystems without POSIX modes.
  }
}

export function writeSecure(path, content) {
  ensureDir(dirname(path));
  const tmp = `${path}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, content, { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, path);
  try {
    chmodSync(path, 0o600);
  } catch {
    // Best effort on filesystems without POSIX modes.
  }
}

export function writeJson(path, value) {
  writeSecure(path, `${JSON.stringify(value, null, 2)}\n`);
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function appendJsonl(path, value) {
  ensureDir(dirname(path));
  appendFileSync(path, `${JSON.stringify(value)}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {
    // Best effort on filesystems without POSIX modes.
  }
}

export function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

export function sha256File(path) {
  return sha256(readFileSync(path));
}

export function slugify(value, max = 48) {
  const slug = value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
  return slug || "task";
}

export function makeTaskId(request) {
  const stamp = nowIso().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return `URF-${stamp}-${slugify(request, 24)}-${randomBytes(2).toString("hex")}`;
}

export function fileHasSubstance(path) {
  if (!existsSync(path)) return false;
  const body = readFileSync(path, "utf8")
    .replace(/^---[\s\S]*?---/m, "")
    .replace(/^#.*$/gm, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\b(TODO|TBD|PLACEHOLDER)\b/gi, "")
    .replace(/[-*_[\]():`>#]/g, "")
    .trim();
  return body.length >= 12;
}

export function normalizeRepoPath(projectRoot, value) {
  const absolute = resolve(projectRoot, value);
  const rel = relative(projectRoot, absolute).replaceAll("\\", "/");
  if (rel.startsWith("../") || rel === "..") {
    throw new Error(`Path is outside the project: ${value}`);
  }
  return rel || ".";
}

export function parseFlags(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const value = args[i];
    if (!value.startsWith("--")) {
      positional.push(value);
      continue;
    }
    const [rawKey, inline] = value.slice(2).split("=", 2);
    if (inline !== undefined) {
      flags[rawKey] = inline;
    } else if (args[i + 1] && !args[i + 1].startsWith("--")) {
      flags[rawKey] = args[i + 1];
      i += 1;
    } else {
      flags[rawKey] = true;
    }
  }
  return { positional, flags };
}

export function splitList(value) {
  if (!value) return [];
  return String(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function commandOutput(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  return {
    ok: result.status === 0,
    text: `${result.stdout || ""}\n${result.stderr || ""}`.trim(),
  };
}

export function semverAtLeast(actual, minimum) {
  const parse = (value) =>
    String(value)
      .split(/[.+-]/)[0]
      .split(".")
      .map((part) => Number.parseInt(part, 10) || 0);
  const left = parse(actual);
  const right = parse(minimum);
  for (let i = 0; i < 3; i += 1) {
    if (left[i] > right[i]) return true;
    if (left[i] < right[i]) return false;
  }
  return true;
}

export function jsonPrint(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}
