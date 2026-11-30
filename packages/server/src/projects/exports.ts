// Exports a browser drew for an agent, unpacked into the project's `exports/` folder.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { checkLimits } from '../play/limits.js';
import { AuthoringError, inside } from './authoring.js';
import type { Workspace } from './workspace.js';

/** The folder in a project that exports go to. Trayful does not watch it or commit it. */
const EXPORTS_FOLDER = 'exports';

interface ZipFile {
  name: string;
  data: Buffer;
}

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;

function broken(): AuthoringError {
  return new AuthoringError('The browser sent an export that is not a ZIP file Trayful made.');
}

/**
 * The files in a ZIP archive whose files are stored as they are, as the browser's
 * export writes them. Anything else, such as compressed files, is refused.
 */
function unzipStored(archive: Buffer): ZipFile[] {
  const end = archive.length - 22;
  if (end < 0 || archive.readUInt32LE(end) !== END_OF_DIRECTORY) throw broken();
  const count = archive.readUInt16LE(end + 10);
  let at = archive.readUInt32LE(end + 16);
  const files: ZipFile[] = [];
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || archive.readUInt32LE(at) !== DIRECTORY_ENTRY) throw broken();
    const method = archive.readUInt16LE(at + 10);
    const size = archive.readUInt32LE(at + 20);
    const nameLength = archive.readUInt16LE(at + 28);
    const local = archive.readUInt32LE(at + 42);
    if (method !== 0 || local + 30 > end || archive.readUInt32LE(local) !== LOCAL_HEADER) {
      throw broken();
    }
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    if (start + size > end) throw broken();
    files.push({
      name: archive.toString('utf8', at + 46, at + 46 + nameLength),
      data: archive.subarray(start, start + size),
    });
    at += 46 + nameLength + archive.readUInt16LE(at + 30) + archive.readUInt16LE(at + 32);
  }
  return files;
}

/**
 * Replaces the project's `exports/<kind>/` folder with the files in an export's ZIP.
 * Returns the folder, relative to the project, and the files in it.
 */
export async function saveExport(
  workspace: Workspace,
  projectId: string,
  kind: string,
  archive: Buffer,
): Promise<{ folder: string; files: string[] }> {
  const files = unzipStored(archive);
  const dir = workspace.project(projectId).dir;
  const folder = `${EXPORTS_FOLDER}/${kind}`;
  const target = inside(dir, folder);
  // Checked before anything is written, so a bad name leaves the last export as it was.
  const placed = files.map((file) => {
    const full = inside(dir, `${folder}/${file.name}`);
    if (!full.startsWith(target + path.sep)) {
      throw new AuthoringError(`"${file.name}" is outside the project folder's ${folder}.`);
    }
    return { ...file, full };
  });
  const bytes = files.reduce((sum, file) => sum + file.data.length, 0);
  await checkLimits(workspace.limits, { kind: 'file', project: projectId, bytes });
  await rm(target, { recursive: true, force: true });
  for (const file of placed) {
    await mkdir(path.dirname(file.full), { recursive: true });
    await writeFile(file.full, file.data);
  }
  return { folder, files: files.map((file) => file.name) };
}
