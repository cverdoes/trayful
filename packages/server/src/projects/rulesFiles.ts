// Adding and deleting a project's rules and player aids from the designer. Their text
// is saved like any other project file (see projectFiles.ts); a title is a heading in it.
import { MANIFEST_FILE, slugify } from '@trayful/formats';
import { isSeq } from 'yaml';
import {
  AuthoringError,
  commit,
  oneAtATime,
  readDocument,
  requireCurrentFormat,
  unusedPath,
  type FileChange,
} from './authoring.js';
import { unlist } from './setupFiles.js';
import type { Workspace } from './workspace.js';
import { yamlText } from './yaml-patch.js';

async function writeNewRules(
  workspace: Workspace,
  projectId: string,
  title: string,
): Promise<{ file: string }> {
  const project = workspace.project(projectId);
  requireCurrentFormat(project);
  const trimmed = title.trim();
  if (!trimmed) throw new AuthoringError('Give the rules a title.');
  const file = unusedPath(project.dir, `rules/${slugify(trimmed) || 'rules'}.md`);
  const changes: FileChange[] = [{ file, content: `# ${trimmed}\n\n` }];
  // A manifest that lists its rules gets the new file too; one that does not finds it in `rules/`.
  const manifest = await readDocument(project.dir, MANIFEST_FILE);
  const listed = manifest.get('rules', true);
  if (isSeq(listed)) {
    listed.add(file);
    changes.push({ file: MANIFEST_FILE, content: yamlText(manifest) });
  }
  await commit(workspace, projectId, changes);
  return { file };
}

/**
 * Starts a rules document or player aid, as `rules/<title>.md` with the title as its
 * heading. When the manifest lists its rules, the new file is added to the list.
 */
export const addRules = oneAtATime(writeNewRules);

async function deleteRulesFile(
  workspace: Workspace,
  projectId: string,
  file: string,
): Promise<{ files: string[] }> {
  const project = workspace.project(projectId);
  requireCurrentFormat(project);
  if (!project.rules.some((r) => r.file === file)) {
    throw new AuthoringError(`"${file}" is not one of the project's rules.`);
  }
  const changes: FileChange[] = [{ file, content: null }];
  const manifest = await readDocument(project.dir, MANIFEST_FILE);
  if (unlist(manifest, 'rules', file)) {
    changes.push({ file: MANIFEST_FILE, content: yamlText(manifest) });
  }
  await commit(workspace, projectId, changes);
  return { files: changes.map((c) => c.file) };
}

/** Deletes a rules document. When the manifest lists it by its path, it leaves the list. */
export const deleteRules = oneAtATime(deleteRulesFile);
