// Managing a project's setups from the designer: giving one a new name, deleting one,
// and choosing the one new tables start from. Each is one checked change to the files.
import { MANIFEST_FILE, type ResolvedProject } from '@trayful/formats';
import { isSeq, isScalar, type Document } from 'yaml';
import {
  AuthoringError,
  commit,
  oneAtATime,
  readDocument,
  requireCurrentFormat,
  type FileChange,
} from './authoring.js';
import type { Workspace } from './workspace.js';
import { yamlText } from './yaml-patch.js';

/**
 * Takes `file` out of a list of paths in the manifest, such as `setups`, where it is
 * listed by its path rather than matched by a pattern. True when it was there.
 */
export function unlist(manifest: Document, key: string, file: string): boolean {
  const listed = manifest.get(key, true);
  if (!isSeq(listed)) return false;
  const before = listed.items.length;
  listed.items = listed.items.filter((item) => !(isScalar(item) && item.value === file));
  return listed.items.length !== before;
}

/** The setup of that id (its file name), refusing an unknown one. */
export function setupFile(project: ResolvedProject, id: string): string {
  const setup = project.setups[id];
  if (!setup) throw new AuthoringError(`There is no setup "${id}".`);
  return setup.file;
}

async function changeSetupName(
  workspace: Workspace,
  projectId: string,
  id: string,
  name: string,
): Promise<{ id: string; name: string }> {
  const project = workspace.project(projectId);
  requireCurrentFormat(project);
  const file = setupFile(project, id);
  const trimmed = name.trim();
  if (!trimmed) throw new AuthoringError('Give the setup a name.');
  const doc = await readDocument(project.dir, file);
  doc.set('name', trimmed);
  await commit(workspace, projectId, [{ file, content: yamlText(doc) }]);
  return { id, name: trimmed };
}

/**
 * Gives a setup a new display name. Its id, the file name that tables and
 * `trayful.yaml` refer to it by, stays as it is.
 */
export const renameSetup = oneAtATime(changeSetupName);

async function deleteSetupFile(
  workspace: Workspace,
  projectId: string,
  id: string,
): Promise<{ id: string; files: string[] }> {
  const project = workspace.project(projectId);
  requireCurrentFormat(project);
  const file = setupFile(project, id);
  const changes: FileChange[] = [{ file, content: null }];
  const manifest = await readDocument(project.dir, MANIFEST_FILE);
  let manifestChanged = false;
  if (project.manifest.setup === id) {
    manifest.delete('setup');
    manifestChanged = true;
  }
  // A setup the manifest lists by its path, rather than by a pattern, leaves the list.
  manifestChanged = unlist(manifest, 'setups', file) || manifestChanged;
  if (manifestChanged) changes.push({ file: MANIFEST_FILE, content: yamlText(manifest) });
  await commit(workspace, projectId, changes);
  return { id, files: changes.map((c) => c.file) };
}

/**
 * Deletes a setup's file. When it was the one new tables start from, or the
 * manifest lists its file by name, `trayful.yaml` stops naming it. Tables made from
 * it keep what is on them; starting one over uses the manifest's setup instead.
 */
export const deleteSetup = oneAtATime(deleteSetupFile);

async function writeDefaultSetup(
  workspace: Workspace,
  projectId: string,
  id: string | null,
): Promise<{ setup: string | null }> {
  const project = workspace.project(projectId);
  requireCurrentFormat(project);
  if (id !== null) setupFile(project, id);
  const manifest = await readDocument(project.dir, MANIFEST_FILE);
  if (id === null) manifest.delete('setup');
  else manifest.set('setup', id);
  await commit(workspace, projectId, [{ file: MANIFEST_FILE, content: yamlText(manifest) }]);
  return { setup: id };
}

/**
 * Sets the setup new tables start from, as `setup` in `trayful.yaml`; `null` takes
 * it out, so new tables lay everything out in rows.
 */
export const setDefaultSetup = oneAtATime(writeDefaultSetup);
