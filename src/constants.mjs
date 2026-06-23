export const SCHEMA_VERSION = 1;

export const STATES = Object.freeze([
  "intake",
  "impact_mapped",
  "contract_pending",
  "planned",
  "approved",
  "implementing",
  "verifying",
  "compiled",
  "closed",
  "blocked",
]);

export const TRANSITIONS = Object.freeze({
  intake: ["impact_mapped", "blocked"],
  impact_mapped: ["contract_pending", "blocked"],
  contract_pending: ["planned", "blocked"],
  planned: ["approved", "contract_pending", "blocked"],
  approved: ["implementing", "contract_pending", "blocked"],
  implementing: ["verifying", "contract_pending", "blocked"],
  verifying: ["compiled", "contract_pending", "blocked"],
  compiled: ["closed", "contract_pending", "blocked"],
  blocked: [],
  closed: [],
});

export const REQUIRED_ARTIFACTS = Object.freeze({
  impact_mapped: ["impact.md"],
  contract_pending: ["impact.md"],
  planned: ["contract.md"],
  approved: ["contract.md", "plan.md"],
  implementing: ["contract.md", "plan.md"],
  verifying: ["contract.md", "plan.md"],
  compiled: ["verification.md", "result.md"],
  closed: ["verification.md", "result.md"],
});

export const ARTIFACT_NAMES = Object.freeze([
  "intake",
  "impact",
  "contract",
  "plan",
  "verification",
  "result",
]);

export const IMPLEMENTATION_STATES = new Set(["implementing", "verifying"]);

export const IMPACT_AREAS = Object.freeze([
  "product",
  "ui-ux",
  "frontend",
  "backend-api",
  "database",
  "security-privacy",
  "infrastructure-operations",
  "performance",
  "compatibility",
  "tests-documentation",
]);

export const DEPENDENCIES = Object.freeze({
  ponytail: {
    minimumVersion: "4.8.1",
    repository: "https://github.com/DietrichGebert/ponytail",
  },
  karpathy: {
    repository: "https://github.com/multica-ai/andrej-karpathy-skills",
    commit: "2c606141936f1eeef17fa3043a72095b4765b9c2",
    sha256: "6e22cc54cb02a5e98ae42d06d9d7292db0c1b43894831b32879beb0166b2aea7",
  },
});
