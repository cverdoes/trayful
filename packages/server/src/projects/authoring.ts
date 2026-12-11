import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { checkLimits } from '../play/limits.js';
import {
  ComponentType,
  InventoryEntry,
  flattenIssues,
  formatPath,
  projectPath,
  type Diagnostic,
  type ResolvedProject,
} from '@trayful/formats';
import { isMap, isSeq, type Document, type YAMLSeq } from 'yaml';
import { dropBrokenSteps, setupsInTheWay, type SetupName } from './setupSteps.js';
import type { Workspace } from './workspace.js';
import { createNode, parseYaml, patchNode, yamlText } from './yaml-patch.js';

/**
 * Edits to a project's files on behalf of an agent. Every edit is checked by
 * reloading the project; if the files no longer load, the edit is undone and the
 * problems are reported, so a project never ends up broken by a tool call.
 * Comments and formatting elsewhere in the YAML files are kept.
 */
export class AuthoringError extends Error {}

/** One problem that made a change break the project: where it is, and what is wrong. */
export interface ChangeProblem {
  /** Path relative to the project folder. */
  file: string;
  line?: number;
  message: string;
}

/**
 * A change that was not made because the project would no longer load. It lists the
 * problems one by one, so the page can explain them rather than print the message.
 */
export class ChangeRefused extends AuthoringError {
  readonly problems: ChangeProblem[];
  constructor(message: string, errors: Diagnostic[]) {
    super(message);
    this.problems = errors.map(({ file, line, message }) => ({ file, line, message }));
  }
}

/** A file changed on disk after the editor read it, so saving would overwrite someone's work. */
export class ConflictError extends AuthoringError {}

const ASSET_FILE = /\.(svg|png|jpe?g|gif|webp|csv)$/i;

export interface FileChange {
  /** Path relative to the project folder. */
  file: string;
  /** New contents, or null to delete the file. */
  content: string | Buffer | null;
}

/**
 * A change refused only because setups use what it takes away. It names them, so the
 * person can be offered to take those steps out of them too.
 */
export class SetupsInTheWay extends ChangeRefused {
  constructor(
    message: string,
    errors: Diagnostic[],
    readonly setups: SetupName[],
  ) {
    super(message, errors);
  }
}

export interface CommitOptions {
  /**
   * Take the steps the change breaks out of the setups, rather than refusing it, when
   * the setups are all it breaks. The steps go in the same change, undone with it.
   */
  fromSetups?: boolean;
}

/** Applies file changes, reloads the project and rolls back if it no longer loads. */
export async function commit(
  workspace: Workspace,
  projectId: string,
  changes: FileChange[],
  { fromSetups = false }: CommitOptions = {},
) {
  const entry = workspace.entry(projectId);
  const loaded = entry.project;
  const originals = new Map<string, Buffer | null>();
  for (const change of changes) {
    const full = inside(entry.dir, change.file);
    originals.set(change.file, existsSync(full) ? await readFile(full) : null);
  }
  await write(entry.dir, changes);
  let problems = await workspace.reload(projectId);
  if (problems.length && fromSetups && loaded) {
    const setups = new Map<string, Buffer>();
    problems = await dropBrokenSteps(workspace, projectId, loaded, setups);
    for (const [file, content] of setups) if (!originals.has(file)) originals.set(file, content);
  }
  if (problems.length) {
    const errors = entry.errors;
    const inTheWay = loaded && setupsInTheWay(loaded, errors);
    await write(
      entry.dir,
      [...originals].map(([file, content]) => ({ file, content })),
    );
    await workspace.reload(projectId);
    throw refusal(problems, errors, inTheWay);
  }
  return workspace.project(projectId);
}

/** Why a change was not made: the setups that use what it takes away, or the problems it caused. */
function refusal(
  problems: string[],
  errors: Diagnostic[],
  setups: SetupName[] | undefined,
): ChangeRefused {
  const list = `\n  ${problems.join('\n  ')}`;
  if (!setups)
    return new ChangeRefused(
      `That change would break the project, so it was not made:${list}`,
      errors,
    );
  const names = setups.map((s) => `"${s.name}"`).join(', ');
  const one = setups.length === 1;
  const which = one ? `The setup ${names} uses` : `The setups ${names} use`;
  const fix = one
    ? 'Take it out of the setup too, or change the setup first'
    : 'Take it out of those setups too, or change them first';
  return new SetupsInTheWay(
    `${which} what that change takes away, so it was not made.\n${fix}:${list}`,
    errors,
    setups,
  );
}

/**
 * Runs the changes made through one workspace one after another. A change reads a
 * file, checks it and writes it back; two at once could both pass the check and the
 * second would overwrite the first.
 */
const queues = new WeakMap<Workspace, Promise<unknown>>();
export function oneAtATime<A extends unknown[], R>(
  change: (workspace: Workspace, ...args: A) => Promise<R>,
): (workspace: Workspace, ...args: A) => Promise<R> {
  return (workspace, ...args) => {
    const run = (queues.get(workspace) ?? Promise.resolve()).then(() => change(workspace, ...args));
    queues.set(
      workspace,
      run.catch(() => undefined),
    );
    return run;
  };
}

async function write(dir: string, changes: FileChange[]): Promise<void> {
  for (const { file, content } of changes) {
    const full = inside(dir, file);
    if (content === null) {
      await rm(full, { force: true });
    } else {
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, content);
    }
  }
}

/** Resolves a project-relative path, refusing anything outside the project folder. */
export function inside(dir: string, file: string): string {
  const full = projectPath(dir, file);
  if (!full) throw new AuthoringError(`"${file}" is outside the project folder.`);
  return full;
}

export async function readDocument(dir: string, file: string): Promise<Document> {
  return parseYaml(await readFile(inside(dir, file), 'utf8'));
}

export function check<T>(
  schema: {
    safeParse(
      v: unknown,
    ): { success: true; data: T } | { success: false; error: { issues: unknown[] } };
  },
  value: unknown,
  what: string,
): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const problems = flattenIssues(result.error.issues as never).map(
    (i) => `${formatPath(i.path) || what}: ${i.message}`,
  );
  throw new AuthoringError(`Invalid ${what}:\n  ${problems.join('\n  ')}`);
}

/** Identifies one version of a file's contents, so an editor can tell whether it changed. */
export function contentHash(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16);
}

/**
 * Projects in the first file format are read but not edited: an edit would write the
 * new format into old files. `trayful migrate` moves them to the current format.
 */
export function requireCurrentFormat(project: ResolvedProject): void {
  if (project.legacy) {
    throw new AuthoringError(
      'This project is still in the first file format (trayful/1). Migrate it first, with `trayful migrate` or the migrate_project tool, then edit it.',
    );
  }
}

/** Where to put a component, and the version of its file the change was made against. */
export interface UpsertOptions {
  /** Library file for a new component. Default: next to components of the same kind. */
  file?: string;
  /**
   * `contentHash` of the type's file when the editor read it. When the file has
   * changed since, the change is refused rather than overwriting the newer version.
   */
  baseHash?: string;
}

async function writeType(
  workspace: Workspace,
  projectId: string,
  definition: unknown,
  options: UpsertOptions = {},
): Promise<{ file: string; created: boolean; project: ResolvedProject; library: Library }> {
  const type = check(ComponentType, definition, 'component');
  const project = workspace.project(projectId);
  requireCurrentFormat(project);
  const existing = project.types[type.id];
  const target = typeFile(project, type, options.file);

  const full = inside(project.dir, target);
  const original = existsSync(full) ? await readFile(full) : null;
  if (options.baseHash !== undefined && original && contentHash(original) !== options.baseHash) {
    throw new ConflictError(
      `${target} changed since you started editing "${type.id}". Reload it to see the newer version, or keep yours to replace it.`,
    );
  }
  const doc = original
    ? parseYaml(original.toString('utf8'))
    : parseYaml('kind: library\ncomponents: []\n');
  const types = doc.get('components');
  if (!isSeq(types)) throw new AuthoringError(`${target} has no "components" list.`);
  if (existing) {
    const node = types.get(existing.source.index, true);
    const patched = patchNode(doc, node, type);
    if (patched !== node) types.set(existing.source.index, patched);
  } else {
    types.add(createNode(doc, type));
  }

  const updated = await commit(workspace, projectId, [{ file: target, content: yamlText(doc) }]);
  if (!updated.types[type.id]) {
    // The manifest's `libraries` patterns do not load this file.
    await commit(workspace, projectId, [{ file: target, content: original }]);
    throw new AuthoringError(
      `${target} is not loaded by the manifest's "libraries" patterns; put the component in one of the library files.`,
    );
  }
  return {
    file: target,
    created: !existing,
    project: updated,
    library: await libraryFiles(workspace, projectId),
  };
}

/**
 * Adds a component type, or changes the type with the same id. A changed type is
 * edited in place, key by key, so comments inside it survive. A new type goes into
 * `options.file` if given, else next to other components of the same kind (`is`).
 */
export const upsertType = oneAtATime(writeType);

/** The library file a type lives in, or the one a new type goes into. */
function typeFile(project: ResolvedProject, type: ComponentType, file?: string): string {
  const existing = project.types[type.id];
  if (file && existing && file !== existing.source.file) {
    throw new AuthoringError(
      `"${type.id}" is defined in ${existing.source.file}; change it there, or remove it first.`,
    );
  }
  const target =
    existing?.source.file ??
    file ??
    Object.values(project.types).find((t) => t.is === type.is)?.source.file ??
    Object.values(project.types)[0]?.source.file ??
    // A project with no components yet, such as an empty one, still has its library files.
    project.libraries[0];
  if (!target) throw new AuthoringError('Give a library file to put the new component in.');
  return target;
}

/** Each library file that defines types, with its `contentHash`, and the file of each type. */
export interface Library {
  files: Record<string, string>;
  types: Record<string, string>;
}

export async function libraryFiles(workspace: Workspace, projectId: string): Promise<Library> {
  const project = workspace.project(projectId);
  const types = Object.fromEntries(
    Object.values(project.types).map((t) => [t.id, t.source.file] as const),
  );
  const files: Record<string, string> = {};
  for (const file of new Set(Object.values(types))) {
    files[file] = contentHash(await readFile(inside(project.dir, file)));
  }
  return { files, types };
}

async function deleteType(
  workspace: Workspace,
  projectId: string,
  id: string,
  options: CommitOptions = {},
): Promise<{ file: string }> {
  const project = workspace.project(projectId);
  requireCurrentFormat(project);
  const type = project.types[id];
  if (!type) throw new AuthoringError(`There is no component "${id}".`);
  const used = project.components.filter((c) => c.type === id).length;
  if (used) {
    throw new AuthoringError(
      `The inventory still has ${used} "${id}" components; take them out of the inventory first.`,
    );
  }
  const doc = await readDocument(project.dir, type.source.file);
  const types = doc.get('components') as YAMLSeq;
  types.delete(type.source.index);
  await commit(workspace, projectId, [{ file: type.source.file, content: yamlText(doc) }], options);
  return { file: type.source.file };
}

/**
 * Removes a component type. Refused while the inventory still uses it. With
 * `fromSetups`, setup steps that still name the type leave the setups.
 */
export const removeType = oneAtATime(deleteType);

async function writeInventory(
  workspace: Workspace,
  projectId: string,
  type: string,
  { entries, fromSetups = false }: { entries: unknown[] } & CommitOptions,
): Promise<{ count: number; file: string }> {
  const change = await inventoryChange(workspace.project(projectId), type, entries);
  const updated = await commit(workspace, projectId, [change], { fromSetups });
  return { count: updated.components.filter((c) => c.type === type).length, file: change.file };
}

/**
 * The inventory file with one type's entries replaced by `entries` (each without
 * `component`), where its first entry was, or at the end.
 */
export async function inventoryChange(
  project: ResolvedProject,
  type: string,
  entries: unknown[],
): Promise<FileChange> {
  requireCurrentFormat(project);
  if (!project.types[type]) throw new AuthoringError(`There is no component "${type}".`);
  const checked = entries.map((e, i) =>
    check(InventoryEntry, { ...(e as object), component: type }, `inventory entry ${i + 1}`),
  );
  const file = project.manifest.inventory;
  const doc = await readDocument(project.dir, file);
  const components = doc.get('components');
  if (!isSeq(components)) throw new AuthoringError(`${file} has no "components" list.`);
  const items = components.items;
  const first = items.findIndex((n: unknown) => isMap(n) && n.get('component') === type);
  const kept = items.filter((n: unknown) => !(isMap(n) && n.get('component') === type));
  const at =
    first === -1
      ? kept.length
      : items.slice(0, first).filter((n: unknown) => kept.includes(n)).length;
  components.items = [
    ...kept.slice(0, at),
    ...checked.map((entry) => doc.createNode(entry, { flow: false })),
    ...kept.slice(at),
  ];
  return { file, content: yamlText(doc) };
}

/**
 * Replaces every inventory entry for one type with the given entries (each like
 * an inventory entry, without `component`). An empty list takes the component out of the box.
 * With `fromSetups`, setup steps that use components it takes away leave the setups.
 */
export const setInventory = oneAtATime(writeInventory);

/** Writes an image or CSV file into the project, as text (SVG, CSV) or base64. */
export async function addAsset(
  workspace: Workspace,
  projectId: string,
  file: string,
  content: { text?: string; base64?: string; bytes?: Buffer },
): Promise<{ file: string; bytes: number }> {
  checkAssetFile(file);
  const given = [content.text, content.base64, content.bytes].filter((c) => c !== undefined);
  if (given.length !== 1) {
    throw new AuthoringError('Give exactly one of "text", "base64" or "from".');
  }
  const project = workspace.project(projectId);
  const data =
    content.bytes ??
    (content.text !== undefined
      ? Buffer.from(content.text)
      : Buffer.from(content.base64!, 'base64'));
  inside(project.dir, file);
  await checkLimits(workspace.limits, { kind: 'file', project: projectId, bytes: data.length });
  await commit(workspace, projectId, [{ file, content: data }]);
  return { file, bytes: data.length };
}

/** Refuses a file of a kind the project cannot use. */
export function checkAssetFile(file: string): void {
  if (!ASSET_FILE.test(file)) {
    throw new AuthoringError('Assets must be .svg, .png, .jpg, .gif, .webp or .csv files.');
  }
}

/**
 * `file`, or `name-2.png`, `name-3.png`… when that file is already in the project:
 * a picture dropped in the designer never replaces artwork already in use.
 */
export function unusedPath(dir: string, file: string): string {
  const ext = path.extname(file);
  const stem = file.slice(0, file.length - ext.length);
  const numbered = (n: number) => (n === 1 ? file : `${stem}-${n}${ext}`);
  let n = 1;
  while (existsSync(inside(dir, numbered(n)))) n++;
  return numbered(n);
}
