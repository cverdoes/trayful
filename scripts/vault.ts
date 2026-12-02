/**
 * `pnpm docs:vault`: builds an Obsidian vault from the source, the pages in
 * `architecture/` and the user docs, into `.reports/vault/`. Open that folder as a vault
 * in Obsidian; build it again to bring it up to date.
 *
 *   --out <dir>  write the vault somewhere else
 */
import path from 'node:path';
import { argv, exit } from 'node:process';
import { ROOT } from './overview/config.js';
import { buildModel } from './overview/site.js';
import { buildVault, checkVault, readRootPages, writeVault } from './overview/vault.js';

const at = argv.indexOf('--out');
const out = path.resolve(ROOT, at >= 0 ? argv[at + 1]! : path.join('.reports', 'vault'));

const vault = buildVault(await buildModel(), await readRootPages());
const problems = checkVault(vault);
for (const problem of problems) console.error(problem);
if (problems.length > 0) {
  console.error(`\nThe vault has ${problems.length} broken links; nothing was written.`);
  exit(1);
}
const count = await writeVault(vault, out);
console.log(`Wrote ${count} notes to ${out}. Open that folder as a vault in Obsidian.`);
