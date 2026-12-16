import { randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  createTable,
  fromTableFile,
  SetupError,
  syncTable,
  toTableFile,
  type NewTableOptions,
  type TableState,
} from '@trayful/core';
import type { ResolvedProject } from '@trayful/formats';
import type { PromptStatus } from './prompts.js';

export class ProjectLoadError extends Error {}

/**
 * A fresh seed for a new table's random generator. Core is deterministic and never
 * picks one itself, so the server does, here.
 */
export function newSeed(): number {
  return randomInt(2 ** 31);
}

/**
 * A table as saved, brought in line with the project files, or a new one made from
 * them when it has no file yet. `fresh` says it was just made.
 */
export async function readOrMakeTable(
  project: ResolvedProject,
  name: string,
  options: Omit<NewTableOptions, 'players'> & { playerCount?: number },
): Promise<{ state: TableState; fresh: boolean }> {
  const file = tableFile(project, name);
  try {
    // The project files may have changed while the table was closed.
    const saved = fromTableFile(JSON.parse(await readFile(file, 'utf8')));
    return { state: syncTable(saved, project), fresh: false };
  } catch (err) {
    const { code, message } = err as NodeJS.ErrnoException;
    if (code !== 'ENOENT') {
      // Node's own message names the full path; a bad file's JSON error does not.
      const why = code ? `the file cannot be read (${code})` : message;
      throw new ProjectLoadError(`Could not open ${path.relative(project.dir, file)}: ${why}.`);
    }
  }
  try {
    const { seed, setup, playerCount: players } = options;
    return {
      state: createTable(project, { name, seed: seed ?? newSeed(), setup, players }),
      fresh: true,
    };
  } catch (err) {
    if (err instanceof SetupError) throw new ProjectLoadError(err.message);
    throw err;
  }
}

/** Where a table is saved: `tables/<name>.json` in its project. */
export function tableFile(project: ResolvedProject, name: string): string {
  return path.join(project.dir, 'tables', `${name}.json`);
}

/** How the file of a table's open prompts ends, after the table's name. */
export const PROMPTS_SUFFIX = '.prompts.json';

/** Where a table's open prompts wait while the server is stopped, beside the table file. */
export function promptsFile(project: ResolvedProject, name: string): string {
  return path.join(project.dir, 'tables', `${name}${PROMPTS_SUFFIX}`);
}

/**
 * Saves a table's file under another name, which the table then carries. `move` takes
 * its open prompts along and removes the old file.
 */
export async function copyTableFile(
  project: ResolvedProject,
  from: string,
  to: string,
  { move = false } = {},
): Promise<void> {
  const state = fromTableFile(JSON.parse(await readFile(tableFile(project, from), 'utf8')));
  await mkdir(path.dirname(tableFile(project, to)), { recursive: true });
  await writeJson(tableFile(project, to), toTableFile({ ...state, table: to }));
  if (!move) return;
  if (existsSync(promptsFile(project, from))) {
    await rename(promptsFile(project, from), promptsFile(project, to));
  }
  await rm(tableFile(project, from), { force: true });
}

/** Writes JSON to a temporary file first, so a crash never leaves half a file. */
async function writeJson(file: string, value: unknown): Promise<void> {
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2) + '\n');
  await rename(tmp, file);
}

/** Writes a table, and the prompts still open beside it. */
export async function writeTable(
  project: ResolvedProject,
  name: string,
  state: TableState,
  open: readonly PromptStatus[],
): Promise<void> {
  const file = tableFile(project, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeJson(file, toTableFile(state));
  await savePrompts(promptsFile(project, name), open);
}

/** Keeps the open prompts with the table, and removes the file once there are none. */
async function savePrompts(file: string, open: readonly PromptStatus[]): Promise<void> {
  if (open.length > 0) await writeJson(file, { prompts: open });
  else await rm(file, { force: true });
}

/**
 * The prompts a table had open when it was last saved. A file that cannot be read loses
 * them rather than keeping the table shut: whoever asked can ask again.
 */
export async function readSavedPrompts(file: string): Promise<PromptStatus[]> {
  try {
    const saved = JSON.parse(await readFile(file, 'utf8')) as { prompts?: PromptStatus[] };
    return Array.isArray(saved.prompts) ? saved.prompts : [];
  } catch {
    return [];
  }
}

const TABLE_NAME = /^[a-z0-9][a-z0-9-]*$/;

export function checkTableName(name: string): void {
  if (!TABLE_NAME.test(name)) {
    throw new ProjectLoadError(
      `Table names use lowercase letters, digits and dashes; got "${name}".`,
    );
  }
}
