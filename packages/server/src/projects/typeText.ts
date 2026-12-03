// A component type as text: the part of its library file that holds it, comments and
// all, for the designer's YAML pane, and saving that text back in its place.
import { readFile } from 'node:fs/promises';
import { ComponentType } from '@trayful/formats';
import { Document, isMap, isNode, isSeq, type Node, type YAMLSeq } from 'yaml';
import {
  AuthoringError,
  ConflictError,
  check,
  commit,
  contentHash,
  inside,
  libraryFiles,
  oneAtATime,
  requireCurrentFormat,
  type Library,
} from './authoring.js';
import type { Workspace } from './workspace.js';
import { parseYaml, yamlText } from './yaml-patch.js';

/** A type's text, the library file it is in, and the version of that file it came from. */
export interface TypeText {
  text: string;
  file: string;
  baseHash: string;
}

/** The text of a type as its library file has it, with the comment above it. */
export async function typeText(
  workspace: Workspace,
  projectId: string,
  id: string,
): Promise<TypeText> {
  const at = await typeInFile(workspace, projectId, id);
  const item = new Document();
  const copy: unknown = nodeAt(at.list, at.index)?.clone();
  // The comment above goes first, once, whether the yaml package keeps it on the item or the list.
  if (isNode(copy)) copy.commentBefore = undefined;
  item.contents = isNode(copy) ? copy : null;
  const above = commentAbove(at.list, at.index);
  const comment = above === undefined ? '' : `${commentLines(above)}\n`;
  return { text: comment + yamlText(item), file: at.file, baseHash: contentHash(at.original) };
}

async function writeTypeText(
  workspace: Workspace,
  projectId: string,
  id: string,
  { text, baseHash }: { text: string; baseHash?: string },
): Promise<Library> {
  requireCurrentFormat(workspace.project(projectId));
  const edited = parseYaml(text);
  const error = edited.errors[0];
  if (error) throw new AuthoringError(error.message.split('\n')[0]);
  const type = check(ComponentType, edited.toJS(), 'component');
  if (type.id !== id) {
    throw new AuthoringError(
      `The text is for "${type.id}", not "${id}". Rename a component with Rename instead.`,
    );
  }
  const at = await typeInFile(workspace, projectId, id);
  if (baseHash !== undefined && contentHash(at.original) !== baseHash) {
    throw new ConflictError(
      `${at.file} changed since you started editing "${id}". Reload it to see the newer version, or keep yours to replace it.`,
    );
  }
  const above = takeLeadingComment(edited);
  at.list.set(at.index, edited.contents);
  setCommentAbove(at.list, at.index, above);
  await commit(workspace, projectId, [{ file: at.file, content: yamlText(at.doc) }]);
  return libraryFiles(workspace, projectId);
}

/**
 * Replaces a type in its library file with the text given, comments included. The text
 * must describe the same type, by its id; the rest of the file is left as it is.
 */
export const saveTypeText = oneAtATime(writeTypeText);

/** Where a type is: its library file, parsed, and its place in the file's components list. */
async function typeInFile(workspace: Workspace, projectId: string, id: string) {
  const project = workspace.project(projectId);
  const type = project.types[id];
  if (!type) throw new AuthoringError(`There is no component "${id}" in a library file yet.`);
  const file = type.source.file;
  const original = await readFile(inside(project.dir, file));
  const doc = parseYaml(original.toString('utf8'));
  const list = doc.get('components', true);
  const index = type.source.index;
  const item: unknown = isSeq(list) ? list.get(index, true) : undefined;
  // The file may have changed since the project was last loaded; never touch another type.
  if (!isSeq(list) || !isMap(item) || item.get('id') !== id) {
    throw new ConflictError(`${file} changed on disk. Reload it, then edit "${id}" again.`);
  }
  return { file, original, doc, list, index };
}

/** The comment on the lines above a list item. The yaml package keeps the first item's on the list. */
function commentAbove(list: YAMLSeq, index: number): string | undefined {
  const comment = index === 0 ? list.commentBefore : nodeAt(list, index)?.commentBefore;
  return comment ?? undefined;
}

function setCommentAbove(list: YAMLSeq, index: number, comment: string | undefined): void {
  if (index === 0) list.commentBefore = comment;
  else {
    const node = nodeAt(list, index);
    if (node) node.commentBefore = comment;
  }
}

function nodeAt(list: YAMLSeq, index: number): Node | undefined {
  const node: unknown = list.get(index, true);
  return isNode(node) ? node : undefined;
}

/**
 * Takes the comment at the top of a text off wherever the parser put it (the document,
 * the map, or its first key), so it can go above the type in the file.
 */
function takeLeadingComment(doc: Document): string | undefined {
  const map = doc.contents;
  const key: unknown = isMap(map) ? map.items[0]?.key : undefined;
  for (const holder of [doc, map, isNode(key) ? key : undefined]) {
    const comment = holder?.commentBefore;
    if (comment) {
      holder.commentBefore = undefined;
      return comment;
    }
  }
  return undefined;
}

/** A comment as YAML writes it, one `#` per line. */
function commentLines(comment: string): string {
  return comment
    .split('\n')
    .map((line) => `#${line}`)
    .join('\n');
}
