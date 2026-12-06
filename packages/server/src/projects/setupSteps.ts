// When an edit takes away what a setup uses, such as the cards of a deck it deals
// from: which setups stand in the way, and taking the steps that use it out of them.
import { readFile, writeFile } from 'node:fs/promises';
import { projectPath, type Diagnostic, type ResolvedProject } from '@trayful/formats';
import { isSeq } from 'yaml';
import type { Workspace } from './workspace.js';
import { parseYaml, yamlText } from './yaml-patch.js';

/** A setup, by its id (its file name) and the name people see. */
export interface SetupName {
  id: string;
  name: string;
}

/**
 * The setups an edit broke, when the setups are all it broke: every error is in one
 * of their files, at one of their steps. Undefined when anything else broke too.
 */
export function setupsInTheWay(
  before: ResolvedProject,
  errors: readonly Diagnostic[],
): SetupName[] | undefined {
  const byFile = new Map(Object.entries(before.setups).map(([id, s]) => [s.file, { id, s }]));
  const broken = new Map<string, SetupName>();
  for (const error of errors) {
    const setup = byFile.get(error.file);
    if (!setup || stepOf(error) === undefined) return undefined;
    broken.set(setup.id, { id: setup.id, name: setup.s.name ?? setup.id });
  }
  return broken.size ? [...broken.values()] : undefined;
}

/** The step a problem in a setup file is in, by its place in `steps`. */
function stepOf(error: Diagnostic): number | undefined {
  const [key, index] = error.path ?? [];
  return key === 'steps' && typeof index === 'number' ? index : undefined;
}

/** How many times steps are taken out: a step can stop working once one before it is gone. */
const ROUNDS = 3;

/**
 * Takes the steps with errors out of the setups the edit broke, and reloads, until
 * the project loads or no setup step is to blame. Each setup file's contents before
 * its first change go into `originals`, so the whole edit can be undone. Returns the
 * problems left.
 */
export async function dropBrokenSteps(
  workspace: Workspace,
  projectId: string,
  before: ResolvedProject,
  originals: Map<string, Buffer>,
): Promise<string[]> {
  const entry = workspace.entry(projectId);
  for (let round = 0; round < ROUNDS; round++) {
    if (!setupsInTheWay(before, entry.errors)) break;
    const steps = new Map<string, Set<number>>();
    for (const error of entry.errors) {
      const at = steps.get(error.file) ?? new Set<number>();
      at.add(stepOf(error)!);
      steps.set(error.file, at);
    }
    for (const [file, drop] of steps) await dropSteps(entry.dir, file, drop, originals);
    await workspace.reload(projectId);
  }
  return entry.problems;
}

async function dropSteps(
  dir: string,
  file: string,
  drop: Set<number>,
  originals: Map<string, Buffer>,
): Promise<void> {
  // The project loaded the file, so it is inside the project folder; never write outside it.
  const full = projectPath(dir, file);
  if (!full) return;
  const content = await readFile(full);
  if (!originals.has(file)) originals.set(file, content);
  const doc = parseYaml(content.toString('utf8'));
  const steps = doc.get('steps', true);
  if (!isSeq(steps)) return;
  steps.items = steps.items.filter((_, i) => !drop.has(i));
  await writeFile(full, yamlText(doc));
}
