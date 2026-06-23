import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { IMPACT_AREAS } from "./constants.mjs";

const RULES = [
  ["security-privacy", /\b(auth|oauth|jwt|session|password|secret|permission|role|security|privacy|encrypt|token|csrf|xss)\b/i],
  ["database", /\b(database|db|sql|schema|migration|prisma|drizzle|postgres|mysql|sqlite|rls|transaction)\b/i],
  ["infrastructure-operations", /\b(deploy|docker|kubernetes|terraform|cloud|worker|lambda|ci|cd|pipeline|production|rollback)\b/i],
  ["ui-ux", /\b(ui|ux|design|accessibility|a11y|layout|responsive|screen|modal|form|mobile)\b/i],
  ["frontend", /\b(frontend|react|vue|svelte|next\.?js|browser|component|css|html)\b/i],
  ["backend-api", /\b(backend|server|api|endpoint|graphql|grpc|webhook|queue)\b/i],
  ["performance", /\b(performance|latency|cache|optimi[sz]e|memory|throughput|slow)\b/i],
  ["compatibility", /\b(compatib|breaking|version|upgrade|legacy|platform|browser|client)\b/i],
  ["tests-documentation", /\b(test|verify|documentation|docs|readme|spec|contract)\b/i],
  ["product", /\b(user|customer|feature|behavior|workflow|requirement|product)\b/i],
];

export function mapImpact(request, projectRoot) {
  const evidence = [];
  let corpus = request;
  const packagePath = join(projectRoot, "package.json");
  if (existsSync(packagePath)) {
    const packageText = readFileSync(packagePath, "utf8");
    corpus += `\n${packageText}`;
    evidence.push("package.json");
  }
  for (const marker of ["pyproject.toml", "Cargo.toml", "go.mod", "wrangler.jsonc", "terraform"]) {
    if (existsSync(join(projectRoot, marker))) {
      corpus += `\n${marker}`;
      evidence.push(marker);
    }
  }

  const areas = RULES.filter(([, pattern]) => pattern.test(corpus)).map(([area]) => area);
  if (!areas.includes("tests-documentation")) areas.push("tests-documentation");

  const highRisk = new Set(["security-privacy", "database", "infrastructure-operations"]);
  const highRiskCount = areas.filter((area) => highRisk.has(area)).length;
  const risk = highRiskCount > 0 || areas.length >= 4 ? "deep" : areas.length >= 3 ? "standard" : "lite";

  return {
    areas: IMPACT_AREAS.filter((area) => areas.includes(area)),
    risk,
    evidence,
  };
}

export function renderImpactMarkdown(impact, practices) {
  return `# Impact map

## Risk

${impact.risk}

## Affected areas

${impact.areas.map((area) => `- ${area}`).join("\n")}

## Repository evidence

${impact.evidence.length ? impact.evidence.map((item) => `- ${item}`).join("\n") : "- Request text only; repository evidence must be expanded during intake."}

## Activated Practice Packs

${practices.length ? practices.map((pack) => `- ${pack.id}: ${pack.title}`).join("\n") : "- None"}

## Required review shape

${impact.risk === "lite"
    ? "Primary agent review with matched Practice Pack checks."
    : impact.risk === "standard"
      ? "Up to two domain reviewers plus an isolated contrarian review."
      : "Up to four domain reviewers plus an isolated contrarian review and explicit rollback analysis."}
`;
}
