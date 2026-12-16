// Between the table and the designer: which component the selection shows, and
// where the pieces of a component are.
import { onTable, type TableContents } from '@trayful/core';

/** The component of the first selected piece, or of the top piece of the first selected stack. */
export function typeOfSelection(
  table: TableContents,
  selection: readonly string[],
): string | undefined {
  for (const id of selection) {
    const object = table.objects[id];
    const piece = object?.kind === 'stack' ? table.objects[object.items.at(-1) ?? ''] : object;
    if (piece?.kind === 'piece') return piece.type;
  }
  return undefined;
}

/**
 * What to select to show the pieces of a component: those lying on the table, and
 * the stacks holding any. Pieces in hands and bags are left out.
 */
export function piecesOfType(table: TableContents, type: string): string[] {
  const found = new Set<string>();
  for (const object of Object.values(table.objects)) {
    if (object.kind !== 'piece' || object.type !== type) continue;
    if (onTable(object)) found.add(object.id);
    else if (object.parent) found.add(object.parent);
  }
  return [...found];
}
