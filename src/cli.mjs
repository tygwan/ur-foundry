import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { TaskService } from "./task-service.mjs";
import { promotePractice, renderPracticeSummary, matchPracticePacks } from "./practices.mjs";
import { runPreflight } from "./preflight.mjs";
import { jsonPrint, parseFlags, resolveProjectRoot, splitList } from "./utils.mjs";

const HELP = `UR Foundry

Usage:
  urf init
  urf preflight --host claude|codex
  urf start <request> --host claude|codex [--skip-preflight] [--parallel]
  urf status [task-id]
  urf inspect [task-id]
  urf artifact <task-id> <name> (--file <path> | --text <text> | stdin)
  urf scope <task-id> <path...>
  urf link <task-id> <type> <url>
  urf advance <task-id> <state> [--note <text>]
  urf approve <task-id> [--by <name>] [--note <text>]
  urf begin <task-id>
  urf verify <task-id>
  urf compile <task-id>
  urf close <task-id>
  urf block <task-id> --reason <text>
  urf resume <task-id>
  urf reopen <task-id> --reason <text>
  urf guard [--tool <name>] [--path <path>] [--command <command>]
  urf search <query> [--limit <n>]
  urf index rebuild
  urf practice match --areas <csv> [--request <text>]
  urf practice promote <id> --title <title> [--tasks <csv> | --approved]
`;

function requireValue(value, message) {
  if (!value) throw new Error(message);
  return value;
}

function readArtifactContent(flags) {
  if (flags.file) return readFileSync(resolve(String(flags.file)), "utf8");
  if (flags.text) return String(flags.text);
  if (!process.stdin.isTTY) return readFileSync(0, "utf8");
  throw new Error("Provide --file, --text, or pipe artifact content on stdin.");
}

function inferHost() {
  if (process.env.CODEX_HOME || process.env.CODEX_THREAD_ID) return "codex";
  if (process.env.CLAUDE_PROJECT_DIR || process.env.CLAUDE_SESSION_ID) return "claude";
  return null;
}

export async function main(argv = process.argv.slice(2)) {
  const { positional, flags } = parseFlags(argv);
  const [command, ...rest] = positional;
  if (!command || ["help", "-h", "--help"].includes(command)) {
    process.stdout.write(HELP);
    return 0;
  }

  const projectRoot = resolveProjectRoot(flags.cwd ? resolve(String(flags.cwd)) : process.cwd());
  const service = new TaskService(projectRoot);
  try {
    if (command === "init") {
      jsonPrint(service.initProject());
      return 0;
    }
    if (command === "preflight") {
      service.initProject();
      const host = requireValue(flags.host || inferHost(), "--host claude|codex is required outside a host session.");
      const result = runPreflight({ host, stateDir: service.stateDir });
      jsonPrint(result);
      return result.ready ? 0 : 2;
    }
    if (command === "start") {
      const host = requireValue(flags.host || inferHost(), "--host claude|codex is required outside a host session.");
      const request = requireValue(rest.join(" "), "Task request is required.");
      try {
        const result = service.start({
          request,
          host,
          skipPreflight: Boolean(flags["skip-preflight"]),
          allowParallel: Boolean(flags.parallel),
        });
        jsonPrint(result);
        return 0;
      } catch (error) {
        if (error.preflight) jsonPrint(error.preflight);
        throw error;
      }
    }
    if (command === "status" || command === "inspect") {
      const loaded = service.loadTask(rest[0]);
      if (command === "status") {
        jsonPrint(loaded.task);
      } else {
        const artifacts = {};
        for (const name of ["intake", "impact", "contract", "plan", "verification", "result"]) {
          const path = `${loaded.taskDir}/${name}.md`;
          artifacts[name] = existsSync(path) ? readFileSync(path, "utf8") : null;
        }
        jsonPrint({ task: loaded.task, artifacts });
      }
      return 0;
    }
    if (command === "artifact") {
      const [id, name] = rest;
      jsonPrint(service.setArtifact(requireValue(id, "Task ID is required."), requireValue(name, "Artifact name is required."), readArtifactContent(flags)));
      return 0;
    }
    if (command === "scope") {
      const [id, ...paths] = rest;
      jsonPrint(service.setScope(requireValue(id, "Task ID is required."), paths));
      return 0;
    }
    if (command === "link") {
      const [id, type, url] = rest;
      jsonPrint(service.addLink(requireValue(id, "Task ID is required."), requireValue(type, "Link type is required."), requireValue(url, "URL is required.")));
      return 0;
    }
    if (command === "advance") {
      const [id, state] = rest;
      jsonPrint(service.transition(requireValue(id, "Task ID is required."), requireValue(state, "Target state is required."), String(flags.note || "")));
      return 0;
    }
    if (command === "approve") {
      jsonPrint(service.approve(requireValue(rest[0], "Task ID is required."), String(flags.by || "user"), String(flags.note || "")));
      return 0;
    }
    if (command === "begin") {
      jsonPrint(service.transition(requireValue(rest[0], "Task ID is required."), "implementing"));
      return 0;
    }
    if (command === "verify") {
      jsonPrint(service.transition(requireValue(rest[0], "Task ID is required."), "verifying"));
      return 0;
    }
    if (command === "compile") {
      jsonPrint(service.transition(requireValue(rest[0], "Task ID is required."), "compiled"));
      return 0;
    }
    if (command === "close") {
      jsonPrint(await service.close(requireValue(rest[0], "Task ID is required.")));
      return 0;
    }
    if (command === "block") {
      jsonPrint(service.block(requireValue(rest[0], "Task ID is required."), requireValue(flags.reason, "--reason is required.")));
      return 0;
    }
    if (command === "resume") {
      jsonPrint(service.resume(requireValue(rest[0], "Task ID is required.")));
      return 0;
    }
    if (command === "reopen") {
      jsonPrint(service.reopen(requireValue(rest[0], "Task ID is required."), requireValue(flags.reason, "--reason is required.")));
      return 0;
    }
    if (command === "guard") {
      const result = service.guard({
        tool: String(flags.tool || "unknown"),
        path: flags.path ? String(flags.path) : null,
        command: flags.command ? String(flags.command) : null,
      });
      jsonPrint(result);
      return result.allowed ? 0 : 2;
    }
    if (command === "search") {
      jsonPrint(service.search(requireValue(rest.join(" "), "Search query is required."), Number(flags.limit || 20)));
      return 0;
    }
    if (command === "index" && rest[0] === "rebuild") {
      service.initProject();
      jsonPrint({ indexed_tasks: service.rebuildIndex() });
      return 0;
    }
    if (command === "practice" && rest[0] === "match") {
      const areas = splitList(flags.areas);
      const request = String(flags.request || "");
      jsonPrint(renderPracticeSummary(matchPracticePacks({ areas, request, projectRoot })));
      return 0;
    }
    if (command === "practice" && rest[0] === "promote") {
      const id = requireValue(rest[1], "Practice ID is required.");
      const result = promotePractice({
        id,
        title: requireValue(flags.title, "--title is required."),
        supportedStacks: splitList(flags.stacks),
        areas: splitList(flags.areas),
        keywords: splitList(flags.keywords),
        questions: splitList(flags.questions),
        preChecks: splitList(flags["pre-checks"]),
        postChecks: splitList(flags["post-checks"]),
        sourceTasks: splitList(flags.tasks),
        approved: Boolean(flags.approved),
      });
      jsonPrint(result);
      return 0;
    }
    throw new Error(`Unknown command: ${argv.join(" ")}`);
  } finally {
    service.dispose();
  }
}
