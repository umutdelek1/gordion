// Writes src/lib/run.json: the Fuji demo run (contracts/demo/fuji-run.json) without the raw transactions, for the
// app's audit, vault and sandbox pages. Run after a new demo run: node scripts/run-index.mjs
import { readFileSync, writeFileSync } from "node:fs";

const run = JSON.parse(readFileSync(new URL("../../contracts/demo/fuji-run.json", import.meta.url), "utf8"));
const slim = {
  chainId: run.chainId,
  clusterId: Number(run.clusterId),
  operator: run.operator,
  solver: run.solver,
  firms: run.firms,
  invoices: run.invoices,
  // How the operator ran the solver for each round: round 1 nets invoices only (no Pim credit offered), later rounds
  // may draw on the vault. The contract would allow credit in any round; this is the operator's policy, shown as such.
  roundPolicy: { 1: { credit: false }, 2: { credit: true }, 3: { credit: true }, 4: { credit: true } },
  steps: run.steps.map((s) => ({ phase: s.phase, label: s.label, from: s.from, hash: s.hash, block: s.fuji?.block ?? null })),
};
writeFileSync(new URL("../src/lib/run.json", import.meta.url), JSON.stringify(slim, null, 2) + "\n");
console.log(`wrote src/lib/run.json (${slim.steps.length} steps)`);
