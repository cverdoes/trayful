import {
  sidesOf,
  type SetupFile,
  type SetupStep,
  type SetupSurface,
  type Vec2,
} from '@trayful/formats/browser';
import { CENTRE, surfacesOf } from './table/surfaces.js';
import {
  onTable,
  type Catalog,
  type Piece,
  type TableObject,
  type TableContents,
} from './table/state.js';

/** A table written down as a setup, and what a setup cannot say about it. */
export interface SavedSetup {
  setup: SetupFile;
  /** Pieces in someone's hand, which a setup does not deal again. */
  inHands: number;
}

/**
 * The setup that lays a table out again as it lies now: its surfaces, then every piece
 * and pile from the bottom up, each where it lies, so boards come before what lies on
 * them. Decks lying face down are shuffled. Placing a card takes it out of its deck,
 * wherever the deck is then. Pieces in hands stay in the box, or in their deck.
 */
export function setupOf(state: TableContents, catalog: Catalog, name: string): SavedSetup {
  const objects = Object.values(state.objects);
  const top = objects.filter(onTable).sort((a, b) => a.z - b.z);
  const surfaces = surfacesOf(state)
    .filter((s) => s.id !== CENTRE)
    .map(savedSurface);
  const steps = [
    ...top.flatMap((o) => objectSteps(state, catalog, o)),
    ...objects.flatMap((o) => (o.kind === 'piece' && o.bag ? [bagStep(o, o.bag)] : [])),
  ];
  return {
    setup: { kind: 'setup', name, ...(surfaces.length ? { surfaces } : {}), steps },
    inHands: objects.filter((o) => o.kind === 'piece' && o.hand !== undefined).length,
  };
}

function objectSteps(state: TableContents, catalog: Catalog, object: TableObject): SetupStep[] {
  if (object.kind === 'piece') return [pieceStep(object, catalog)];
  return object.name === undefined ? pileSteps(state, object) : [deckStep(state, object)];
}

function savedSurface(surface: ReturnType<typeof surfacesOf>[number]): SetupSurface {
  const { id, name, seat, color } = surface;
  return { id, name, ...(seat ? { seat } : {}), ...(color ? { color } : {}) };
}

/** A deck where it lies, shuffled when it lies face down. */
function deckStep(state: TableContents, deck: TableObject & { kind: 'stack' }): SetupStep {
  const face = topFace(state, deck);
  return {
    place: { deck: deck.name! },
    ...where(deck),
    ...(face === 'down' ? { face, shuffle: true } : { face }),
    ...(deck.locked ? { lock: true } : {}),
  };
}

/**
 * A pile made on the table, one piece at a time from the bottom. In a drop area they
 * pile up again; elsewhere each lies on its own where the pile was.
 */
function pileSteps(state: TableContents, pile: TableObject & { kind: 'stack' }): SetupStep[] {
  return pile.items.map((id) => {
    const piece = state.objects[id] as Piece;
    return { place: id, ...where(pile), face: piece.face, ...(pile.locked ? { lock: true } : {}) };
  });
}

/** A piece where it lies. Cards say which side is up: out of a deck they would lie face down. */
function pieceStep(piece: Piece, catalog: Catalog): SetupStep {
  const type = catalog[piece.type];
  return {
    place: piece.id,
    ...where(piece),
    ...(type && sidesOf(type) === 2 ? { face: piece.face } : {}),
    ...(piece.locked ? { lock: true } : {}),
  };
}

function bagStep(piece: Piece, bag: string): SetupStep {
  return { place: piece.id, at: bag };
}

/** Where an object lies: the spot it sits in, or its position, surface and turn. */
function where(object: TableObject): {
  at: Vec2 | string;
  surface?: string;
  rot?: number;
} {
  if (object.snap) return { at: object.snap };
  const at: Vec2 = [round(object.pos[0]), round(object.pos[1])];
  return {
    at,
    ...(object.surface && object.surface !== CENTRE ? { surface: object.surface } : {}),
    ...(object.rot ? { rot: object.rot } : {}),
  };
}

function topFace(state: TableContents, stack: TableObject & { kind: 'stack' }): 'up' | 'down' {
  const top = state.objects[stack.items.at(-1) ?? ''];
  return top?.kind === 'piece' ? top.face : 'down';
}

const round = (n: number) => Math.round(n * 10) / 10;
