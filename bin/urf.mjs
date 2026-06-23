#!/usr/bin/env node

import { main } from "../src/cli.mjs";

try {
  const code = await main();
  process.exitCode = code;
} catch (error) {
  process.stderr.write(`ur-foundry: ${error.message}\n`);
  process.exitCode = error.code || 1;
}
