// Images an agent on this computer hands Trayful by path, instead of sending the
// file through the conversation: read only from folders the host allows, and only
// when the file is an image, as its first bytes show.
import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { AuthoringError } from './authoring.js';

/** The largest image read from a path, in bytes, as large as the designer takes. */
const LOCAL_IMAGE_LIMIT = 15 * 1024 * 1024;

/** The kinds of image a project can use, by what their files start with. */
const KINDS: { kind: string; extensions: string[]; is: (start: Buffer) => boolean }[] = [
  {
    kind: 'a PNG',
    extensions: ['.png'],
    is: (b) =>
      b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    kind: 'a JPEG',
    extensions: ['.jpg', '.jpeg'],
    is: (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  },
  { kind: 'a GIF', extensions: ['.gif'], is: (b) => /^GIF8[79]a/.test(b.toString('latin1', 0, 6)) },
  {
    kind: 'a WebP',
    extensions: ['.webp'],
    is: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  },
  { kind: 'an SVG', extensions: ['.svg'], is: isSvg },
];

/** Declarations, comments and a doctype, which may come before an SVG file's root element. */
const PROLOG = /<\?[^>]*>|<!--[\s\S]*?-->|<![^>]*>/g;

/** An SVG file is text: an optional byte order mark and prolog, then the root element. */
function isSvg(start: Buffer): boolean {
  const head = start.toString('utf8', 0, 4096).replace('\uFEFF', '').replaceAll(PROLOG, '').trim();
  return /^<svg[\s>]/i.test(head);
}

/**
 * The image at `from`, a path on this computer, for `file` in a project. Relative
 * paths start at the first allowed folder. The file, with any links followed, must
 * be inside one of `folders`, an image of the kind `file`'s extension names, and no
 * larger than LOCAL_IMAGE_LIMIT.
 */
export async function readLocalImage(
  from: string,
  file: string,
  folders: readonly string[],
): Promise<Buffer> {
  if (folders.length === 0) {
    throw new AuthoringError(
      'This Trayful does not read files on the computer for agents. Send the image as base64 instead.',
    );
  }
  const real = await realpath(path.resolve(folders[0]!, from)).catch(() => {
    throw new AuthoringError(`There is no file "${from}".`);
  });
  if (!(await insideAny(real, folders))) {
    // Which folders those are is left out: they are where Trayful runs, not the agent's business.
    throw new AuthoringError(`"${from}" is outside the folders Trayful reads images from.`);
  }
  const data = await readCapped(real, from);
  const kind = KINDS.find((k) => k.extensions.includes(path.extname(file).toLowerCase()));
  if (!kind)
    throw new AuthoringError(
      'Only images (.svg, .png, .jpg, .gif, .webp) can be read from a path.',
    );
  if (!kind.is(data))
    throw new AuthoringError(`"${from}" is not ${kind.kind} image, as "${file}" would be.`);
  return data;
}

/** Whether a real path is in one of the folders, or is one, with their links followed too. */
async function insideAny(real: string, folders: readonly string[]): Promise<boolean> {
  for (const folder of folders) {
    const root = await realpath(folder).catch(() => undefined);
    if (root === undefined) continue;
    const relative = path.relative(root, real);
    const outside = relative === '..' || relative.startsWith(`..${path.sep}`);
    if (relative !== '' && !outside && !path.isAbsolute(relative)) return true;
  }
  return false;
}

/** A regular file's bytes, refusing one larger than the limit without reading it all. */
async function readCapped(real: string, from: string): Promise<Buffer> {
  const handle = await open(real, 'r');
  try {
    const stats = await handle.stat();
    if (!stats.isFile()) throw new AuthoringError(`"${from}" is not a file.`);
    if (stats.size > LOCAL_IMAGE_LIMIT) {
      throw new AuthoringError(
        `"${from}" is larger than ${LOCAL_IMAGE_LIMIT / 1024 / 1024} MB, the most Trayful takes for an image.`,
      );
    }
    const data = Buffer.alloc(stats.size);
    const { bytesRead } = await handle.read(data, 0, stats.size, 0);
    return data.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}
