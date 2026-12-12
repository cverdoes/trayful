// Copies of a stackable component outside any deck come out of the box in one stack.
import { isStackable } from '@trayful/formats/browser';
import type { ComponentSpec, ResolvedProject } from '@trayful/formats';
import { onTable, type Piece, type Stack, type TableObject } from './state.js';

/** The unnamed stack loose copies of a component pile up in: one for each player's kit. */
export function pileId({ type, kit }: Pick<ComponentSpec, 'type' | 'kit'>): string {
  return kit ? `pile:${type}:${kit}` : `pile:${type}`;
}

/**
 * Piles up the loose pieces among `ids`: the copies of a stackable component outside
 * any deck go into one unnamed stack, which lies where the first of them lay, with
 * the first on top. Copies join their pile when it is already on the table; a lone
 * copy with no pile to join stays where it is. Changes `objects` in place, and
 * returns `ids` with each new pile in the place of its first piece and the other
 * pieces that went into a pile left out.
 */
export function pileUp(
  objects: Record<string, TableObject>,
  project: Pick<ResolvedProject, 'components' | 'types'>,
  ids: readonly string[],
): string[] {
  const piles = loosePiles(objects, project, ids);
  const firsts = new Map<string, string>();
  const gone = new Set<string>();
  for (const [id, pieces] of piles) {
    const pile = objects[id];
    if (pile?.kind !== 'stack' && pieces.length < 2) continue;
    for (const piece of pieces) {
      objects[piece.id] = withoutSnap({ ...piece, parent: id, z: 0 });
      gone.add(piece.id);
    }
    // Stacks list their items from the bottom up; the first copy goes on top.
    const items = pieces.map((p) => p.id).reverse();
    if (pile?.kind === 'stack') {
      objects[id] = { ...pile, items: [...items, ...pile.items] };
      continue;
    }
    objects[id] = newPile(id, pieces[0]!, items);
    firsts.set(pieces[0]!.id, id);
  }
  return ids.flatMap((id) => firsts.get(id) ?? (gone.has(id) ? [] : [id]));
}

/** The loose pieces among `ids` that pile up, by the pile they go into. */
function loosePiles(
  objects: Readonly<Record<string, TableObject>>,
  { components, types }: Pick<ResolvedProject, 'components' | 'types'>,
  ids: readonly string[],
): Map<string, Piece[]> {
  const specs = new Map(components.map((c) => [c.id, c]));
  const piles = new Map<string, Piece[]>();
  for (const id of ids) {
    const object = objects[id];
    const spec = specs.get(id);
    const type = spec && types[spec.type];
    if (object?.kind !== 'piece' || !onTable(object) || !type || spec.deck) continue;
    if (!isStackable(type)) continue;
    const pile = pileId(spec);
    piles.set(pile, [...(piles.get(pile) ?? []), object]);
  }
  return piles;
}

/** A pile lying where its first piece lay, on the same surface. */
function newPile(id: string, first: Piece, items: string[]): Stack {
  const stack: Stack = { kind: 'stack', id, pos: first.pos, rot: first.rot, z: first.z, items };
  if (first.surface !== undefined) stack.surface = first.surface;
  return stack;
}

function withoutSnap(piece: Piece): Piece {
  const next = { ...piece };
  delete next.snap;
  return next;
}
