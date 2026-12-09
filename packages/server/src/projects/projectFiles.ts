// The project's own files as text, for the designer's Project and Rules pages: the
// manifest, the inventory, the assets file, the setups, the libraries and the rules,
// each read and saved whole.
// Saving checks the project as every other edit does, and undoes a change that breaks it.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { ASSETS_FILE, MANIFEST_FILE, type ResolvedProject } from '@trayful/formats';
import { checkLimits } from '../play/limits.js';
import {
  AuthoringError,
  ConflictError,
  commit,
  contentHash,
  inside,
  oneAtATime,
  requireCurrentFormat,
} from './authoring.js';
import type { Workspace } from './workspace.js';
import { parseYaml } from './yaml-patch.js';

/** What a project file is for, which says where the designer lists it. */
type ProjectFileKind = 'manifest' | 'inventory' | 'assets' | 'setup' | 'library' | 'rules';

/** One of the project's YAML or Markdown files, by its path in the project folder. */
export interface ProjectFile {
  file: string;
  kind: ProjectFileKind;
  /** A setup's id, its file name, by which tables and the manifest name it. */
  setup?: string;
}

/** A file's text, and the version of it the text came from. */
export interface FileText {
  text: string;
  baseHash: string;
}

/**
 * The text files the project loads, in the order the designer lists them: the
 * manifest, the inventory and the assets file, then the setups, the libraries and
 * the rules. Only these can be read or saved as text; CSV files and images have
 * pages of their own.
 */
export function projectFiles(project: ResolvedProject): ProjectFile[] {
  const assets = project.manifest.assets ?? ASSETS_FILE;
  const files: ProjectFile[] = [
    { file: MANIFEST_FILE, kind: 'manifest' },
    { file: project.manifest.inventory, kind: 'inventory' },
  ];
  if (existsSync(inside(project.dir, assets))) files.push({ file: assets, kind: 'assets' });
  for (const [setup, { file }] of Object.entries(project.setups)) {
    files.push({ file, kind: 'setup', setup });
  }
  for (const file of project.libraries) files.push({ file, kind: 'library' });
  for (const { file } of project.rules) files.push({ file, kind: 'rules' });
  return files;
}

/** The project file at `file`, refusing any other path. */
function projectFile(project: ResolvedProject, file: string): ProjectFile {
  const found = projectFiles(project).find((f) => f.file === file);
  if (!found) throw new AuthoringError(`"${file}" is not one of the project's text files.`);
  return found;
}

/** A project file's text as it is now, with its version. */
export async function fileText(
  workspace: Workspace,
  projectId: string,
  file: string,
): Promise<FileText> {
  const project = workspace.project(projectId);
  projectFile(project, file);
  const content = await readFile(inside(project.dir, file));
  return { text: content.toString('utf8'), baseHash: contentHash(content) };
}

async function writeFileText(
  workspace: Workspace,
  projectId: string,
  file: string,
  { text, baseHash }: { text: string; baseHash?: string },
): Promise<FileText> {
  const project = workspace.project(projectId);
  requireCurrentFormat(project);
  const { kind } = projectFile(project, file);
  const error = kind === 'rules' ? undefined : parseYaml(text).errors[0];
  if (error) throw new AuthoringError(error.message.split('\n')[0]);
  if (baseHash !== undefined) {
    const now = contentHash(await readFile(inside(project.dir, file)));
    if (now !== baseHash) {
      throw new ConflictError(
        `${file} changed since you started editing it. Reload it to see the newer version, or keep yours to replace it.`,
      );
    }
  }
  await checkLimits(workspace.limits, {
    kind: 'file',
    project: projectId,
    bytes: Buffer.byteLength(text),
  });
  await commit(workspace, projectId, [{ file, content: text }]);
  return { text, baseHash: contentHash(text) };
}

/**
 * Replaces a project file with the text given, exactly as typed. Refused when the
 * file changed since `baseHash`, and undone when the project no longer loads.
 */
export const saveFileText = oneAtATime(writeFileText);
