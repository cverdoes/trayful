// Saving a setup: the table written down as setup steps, or YAML an agent wrote, in a
// new file under setups/, checked like every other authoring change.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { setupOf, type TableState } from '@trayful/core';
import { checkLimits } from '../play/limits.js';
import { slugify } from '@trayful/formats';
import { Document, isMap, isPair, isScalar, isSeq, visit, type YAMLMap, type YAMLSeq } from 'yaml';
import {
  AuthoringError,
  ConflictError,
  commit,
  inside,
  oneAtATime,
  requireCurrentFormat,
} from './authoring.js';
import type { Workspace } from './workspace.js';
import { parseYaml, yamlText } from './yaml-patch.js';

export interface SavedSetupResult {
  /** The setup's name as tables and `trayful.yaml` refer to it: its file name. */
  id: string;
  file: string;
  /** Pieces in hands, which the setup leaves out. */
  inHands: number;
}

/** What to call a saved setup, and whether it may replace one of that name. */
export interface SetupName {
  name: string;
  replace?: boolean;
}

/** The setup's id and file for a name, refusing to replace one unless asked to. */
function newSetupFile(
  workspace: Workspace,
  projectId: string,
  { name, replace = false }: SetupName,
): { id: string; file: string } {
  const project = workspace.project(projectId);
  requireCurrentFormat(project);
  const id = slugify(name);
  if (!id) throw new AuthoringError('Give the setup a name with a letter or digit in it.');
  const file = `setups/${id}.yaml`;
  if (!replace && existsSync(inside(project.dir, file))) {
    // A conflict, so the browser can offer to replace it.
    throw new ConflictError(`There is already a setup "${id}".`);
  }
  return { id, file };
}

/** Writes a setup file, undoing it when the project does not take it in as a setup. */
async function writeSetupFile(
  workspace: Workspace,
  projectId: string,
  { id, file }: { id: string; file: string },
  content: string,
): Promise<void> {
  const project = workspace.project(projectId);
  await checkLimits(workspace.limits, {
    kind: 'file',
    project: projectId,
    bytes: Buffer.byteLength(content),
  });
  const full = inside(project.dir, file);
  const before = existsSync(full) ? await readFile(full) : null;
  const saved = await commit(workspace, projectId, [{ file, content }]);
  if (!saved.setups[id]) {
    await commit(workspace, projectId, [{ file, content: before }]);
    throw new AuthoringError(
      `trayful.yaml lists its setups, and ${file} is not among them. Add it there, or save the setup under a name it lists.`,
    );
  }
}

async function writeSetup(
  workspace: Workspace,
  projectId: string,
  table: TableState,
  name: SetupName,
): Promise<SavedSetupResult> {
  const target = newSetupFile(workspace, projectId, name);
  const { setup, inHands } = setupOf(table, workspace.project(projectId).types, name.name.trim());
  await writeSetupFile(workspace, projectId, target, setupText(setup));
  return { ...target, inHands };
}

/**
 * Writes the table as it lies now into `setups/<name>.yaml`, which Start over and new
 * tables can then set up from. Refuses to overwrite a setup unless `replace` is true.
 */
export const saveSetup = oneAtATime(writeSetup);

async function writeSetupYaml(
  workspace: Workspace,
  projectId: string,
  yaml: string,
  name: SetupName,
): Promise<{ id: string; file: string }> {
  const target = newSetupFile(workspace, projectId, name);
  const doc = parseYaml(yaml);
  const error = doc.errors[0];
  if (error) throw new AuthoringError(error.message.split('\n')[0]);
  if (!isMap(doc.contents)) {
    throw new AuthoringError('A setup is a map, with `steps` (see the setup reference).');
  }
  // Its kind and name lead the file, as in the setups Trayful writes.
  const kind = doc.get('kind') ?? 'setup';
  doc.delete('kind');
  doc.delete('name');
  doc.contents.items.unshift(
    doc.createPair('kind', kind),
    doc.createPair('name', name.name.trim()),
  );
  await writeSetupFile(workspace, projectId, target, yamlText(doc));
  return target;
}

/**
 * Writes a setup from YAML into `setups/<name>.yaml`, with `name` as its name and
 * `kind: setup` unless it says otherwise, checked like every edit. Refuses to
 * overwrite a setup unless `replace` is true.
 */
export const createSetup = oneAtATime(writeSetupYaml);

/** A setup as the example projects write them: positions and short maps on one line. */
export function setupText(setup: object): string {
  const doc = new Document(setup);
  visit(doc, {
    Seq: (_key, node) => {
      if (node.items.every(isScalar)) node.flow = true;
    },
    Map: (_key, node, path) => {
      if (onOneLine(node, path)) node.flow = true;
    },
  });
  return yamlText(doc);
}

/** A deck to place, `{ deck: actions }`, or a surface in the list of surfaces. */
function onOneLine(node: YAMLMap, path: readonly unknown[]): boolean {
  const parent = path.at(-1);
  if (isPair(parent)) return isScalar(parent.key) && parent.key.value === 'place';
  const owner = path.at(-2);
  return (
    isSeq(parent as YAMLSeq) &&
    isPair(owner) &&
    isScalar(owner.key) &&
    owner.key.value === 'surfaces' &&
    node.items.every((item) => isScalar(item.value))
  );
}
