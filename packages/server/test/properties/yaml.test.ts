// Properties of editing a project's YAML files, checked with random edits to every
// YAML file in the examples: the file then holds exactly what the edit meant, an edit
// that changes nothing leaves the file byte for byte, and changing values keeps every
// comment the author wrote.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseYaml, patchNode, yamlText } from '../../src/projects/yaml-patch.js';
import { examples } from '../paths.js';

/** Every YAML file in the example projects, by path, with its text. */
let files: [string, string][] = [];
beforeAll(async () => {
  const names = (await readdir(examples, { recursive: true })).filter((f) => f.endsWith('.yaml'));
  names.sort();
  files = await Promise.all(
    names.map(async (f) => [f, await readFile(path.join(examples, f), 'utf8')] as [string, string]),
  );
});

/** Writes `text` back after patching its whole document to hold `value`. */
function patched(text: string, value: unknown): string {
  const doc = parseYaml(text);
  const node = patchNode(doc, doc.contents, value);
  if (node !== doc.contents) doc.contents = node as typeof doc.contents;
  return yamlText(doc);
}

/** A value read back from text, as a plain object. */
const read = (text: string): unknown => parseYaml(text).toJS();

/** The comments of a file, as written, in order. */
function comments(text: string): string[] {
  const doc = parseYaml(text);
  const all: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const { comment, commentBefore } = node as { comment?: string; commentBefore?: string };
    if (commentBefore) all.push(commentBefore);
    if (comment) all.push(comment);
    for (const child of Object.values(node)) if (child && typeof child === 'object') walk(child);
  };
  walk(doc);
  return all;
}

/** A value to put in place of another: text that YAML must quote now and then, a number, a yes or no. */
const scalarArb = fc.oneof(
  fc.string({ maxLength: 12 }),
  fc.constantFrom(
    '',
    'null',
    'true',
    '- item',
    'a: b',
    '#hash',
    "it's",
    '[1, 2]',
    '0x10',
    ' padded ',
  ),
  fc.integer({ min: -1000, max: 100_000 }),
  fc.boolean(),
);

/** One edit: where in the file (as numbers that pick a path), what kind, and what to put. */
interface Edit {
  path: number[];
  kind: number;
  scalar: string | number | boolean;
}

const editArb: fc.Arbitrary<Edit> = fc.record({
  path: fc.array(fc.nat(), { minLength: 1, maxLength: 6 }),
  kind: fc.nat(),
  scalar: scalarArb,
});

const isMap = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The children of a map or list, by key or index. */
function childrenOf(value: unknown): (string | number)[] {
  if (Array.isArray(value)) return value.map((_, i) => i);
  return isMap(value) ? Object.keys(value) : [];
}

/**
 * A copy of `value` with one edit made where the path leads: a value replaced, a key
 * removed or added, a list item removed, copied or moved.
 */
function edited(value: unknown, edit: Edit, depth = 0): unknown {
  const children = childrenOf(value);
  const pick = edit.path[depth];
  if (pick !== undefined && children.length > 0 && depth < edit.path.length - 1) {
    const key = children[pick % children.length]!;
    if (Array.isArray(value)) {
      return (value as unknown[]).map((v, i) => (i === key ? edited(v, edit, depth + 1) : v));
    }
    const map = value as Record<string, unknown>;
    return { ...map, [key]: edited(map[key as string], edit, depth + 1) };
  }
  return changedHere(value, edit, children);
}

function changedHere(value: unknown, edit: Edit, children: (string | number)[]): unknown {
  const at = (edit.path.at(-1) ?? 0) % Math.max(children.length, 1);
  if (Array.isArray(value) && value.length > 0) {
    const list = [...value];
    if (edit.kind % 3 === 0) list.splice(at, 1);
    else if (edit.kind % 3 === 1) list.splice(at, 0, structuredClone(list[at]));
    else list.push(list.splice(at, 1)[0]);
    return list;
  }
  if (isMap(value) && children.length > 0) {
    if (edit.kind % 2 === 0) {
      return Object.fromEntries(Object.entries(value).filter(([key]) => key !== children[at]));
    }
    return { ...value, [`extra-${edit.kind % 7}`]: edit.scalar };
  }
  return edit.scalar;
}

/** The paths to every plain value in a document, such as `['layers', 0, 'text']`. */
function leaves(value: unknown, at: (string | number)[] = []): (string | number)[][] {
  const children = childrenOf(value);
  if (children.length === 0) return isMap(value) || Array.isArray(value) ? [] : [at];
  return children.flatMap((key) =>
    leaves((value as Record<string | number, unknown>)[key], [...at, key]),
  );
}

/** A copy of `value` holding `scalar` at `path`. */
function withLeaf(value: unknown, path: (string | number)[], scalar: unknown): unknown {
  if (path.length === 0) return scalar;
  const [key, ...rest] = path;
  if (Array.isArray(value)) {
    return (value as unknown[]).map((v, i) => (i === key ? withLeaf(v, rest, scalar) : v));
  }
  const map = value as Record<string, unknown>;
  return { ...map, [key!]: withLeaf(map[key as string], rest, scalar) };
}

const fileArb = fc.nat();

describe('editing a YAML file', () => {
  it('writes back every example file byte for byte when nothing changes', () => {
    for (const [name, text] of files) expect(patched(text, read(text)), name).toBe(text);
  });

  it('leaves the file holding exactly what the edits meant', async () => {
    await fc.assert(
      fc.property(fileArb, fc.array(editArb, { minLength: 1, maxLength: 3 }), (pick, edits) => {
        const [name, text] = files[pick % files.length]!;
        const value = edits.reduce(edited, read(text));
        expect(read(patched(text, value)), name).toEqual(value);
      }),
    );
  });

  it('keeps every comment when the edits only change values', async () => {
    const changes = fc.array(fc.tuple(fc.nat(), scalarArb), { minLength: 1, maxLength: 4 });
    await fc.assert(
      fc.property(fileArb, changes, (pick, picks) => {
        const [name, text] = files[pick % files.length]!;
        const original = read(text);
        const paths = leaves(original);
        fc.pre(paths.length > 0);
        const value = picks.reduce(
          (v, [at, scalar]) => withLeaf(v, paths[at % paths.length]!, scalar),
          original,
        );
        expect(comments(patched(text, value)), name).toEqual(comments(text));
      }),
    );
  });
});
