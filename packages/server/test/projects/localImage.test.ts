import { mkdir, mkdtemp, symlink, truncate, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { readLocalImage } from '../../src/projects/localImage.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const SVG =
  '﻿<?xml version="1.0"?>\n<!-- art -->\n<!DOCTYPE svg>\n<svg xmlns="http://www.w3.org/2000/svg"/>';

describe('images read from a path on this computer', () => {
  let root: string;
  let repo: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'trayful-local-image-'));
    repo = path.join(root, 'repo');
    await mkdir(path.join(repo, 'art'), { recursive: true });
    await writeFile(path.join(repo, 'art', 'sheet.png'), PNG);
    await writeFile(path.join(repo, 'art', 'card.svg'), SVG);
    await writeFile(path.join(repo, 'art', 'notes.png'), 'not an image');
    await writeFile(path.join(root, 'secret.png'), PNG);
  });

  it('reads an image inside an allowed folder, by a path relative to it or absolute', async () => {
    expect(await readLocalImage('art/sheet.png', 'assets/sheet.png', [repo])).toEqual(PNG);
    const svg = await readLocalImage(path.join(repo, 'art', 'card.svg'), 'assets/card.svg', [repo]);
    expect(svg.toString()).toBe(SVG);
  });

  it('refuses everything when no folder is allowed', async () => {
    await expect(readLocalImage('art/sheet.png', 'assets/sheet.png', [])).rejects.toThrow(
      /does not read files on the computer/,
    );
  });

  it('refuses a file outside the allowed folders, by a path or through a link', async () => {
    await expect(readLocalImage('../secret.png', 'assets/s.png', [repo])).rejects.toThrow(
      /outside the folders/,
    );
    await symlink(path.join(root, 'secret.png'), path.join(repo, 'art', 'linked.png'));
    await expect(readLocalImage('art/linked.png', 'assets/s.png', [repo])).rejects.toThrow(
      /outside the folders/,
    );
    await expect(readLocalImage('art/missing.png', 'assets/s.png', [repo])).rejects.toThrow(
      /There is no file/,
    );
  });

  it('refuses what is not an image of the kind the project file names', async () => {
    await expect(readLocalImage('art/notes.png', 'assets/n.png', [repo])).rejects.toThrow(
      /not a PNG image/,
    );
    await expect(readLocalImage('art/sheet.png', 'assets/sheet.svg', [repo])).rejects.toThrow(
      /not an SVG image/,
    );
    await expect(readLocalImage('art/card.svg', 'data/cards.csv', [repo])).rejects.toThrow(
      /Only images/,
    );
    await expect(readLocalImage('art', 'assets/art.png', [repo])).rejects.toThrow(/not a file/);
  });

  it('refuses an image larger than the designer takes', async () => {
    const big = path.join(repo, 'art', 'big.png');
    await writeFile(big, PNG);
    await truncate(big, 16 * 1024 * 1024);
    await expect(readLocalImage('art/big.png', 'assets/big.png', [repo])).rejects.toThrow(
      /larger than 15 MB/,
    );
  });
});
