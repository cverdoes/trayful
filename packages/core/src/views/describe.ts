import {
  seatOfHand,
  takesMarks,
  type DropMode,
  type Mark,
  type Vec2,
} from '@trayful/formats/browser';
import { objectSize } from '../table/layout.js';
import { markKey, stampsFor } from '../commands/marks.js';
import { backData } from './privacy.js';
import { allSpots, occupants, type SnapSpot } from '../placement/snap.js';
import {
  handCounts,
  handOf,
  onTable,
  pieceAt,
  piecesOf,
  bagCounts,
  type Catalog,
  type Piece,
  type TableObject,
  type TableContents,
} from '../table/state.js';
import { handTarget } from '../table/refs.js';
import { surfaceOf } from '../table/surfaces.js';
import { overviewLines, setupLines, surfaceLines, turnLines } from './overview.js';

/**
 * Readable views of a table for agents. Face-down cards keep their secrets:
 * their data, and the order of cards in a pile, only show with `reveal`.
 */

export interface PieceSummary {
  id: string;
  /** Id of the component in the library. */
  type: string;
  /** What it is: `piece`, `zone`, `die` or `counter`. */
  is: string;
  face?: 'up' | 'down';
  /** The component's fields; left out while it lies face down, unless revealed. */
  data?: Record<string, unknown>;
  value?: number | string;
}

export interface ObjectSummary {
  id: string;
  kind: 'piece' | 'stack';
  /** Centre, in millimetres. */
  pos: Vec2;
  rot: number;
  size: Vec2;
  locked?: boolean;
  /** For a piece: the piece itself. For a stack: its top piece. */
  top: PieceSummary;
  /** Stacks only: how many pieces it holds. */
  count?: number;
  /** Stacks only, when revealed: the pieces from bottom to top. */
  items?: PieceSummary[];
  /** Pieces inside a stack: the stack's id. */
  parent?: string;
  /** The snap spot or area the object sits in, such as `main-board/market/2`. */
  snap?: string;
  /** The surface it lies on, when not the Centre. */
  surface?: string;
  /** Stacks laid out as a `fan` or `spread`, where every piece shows. */
  layout?: 'fan' | 'spread';
  /** Pieces with stamp or text spots: what is on them, by `area/index`; hidden face down unless revealed. */
  marks?: Record<string, Mark>;
}

export interface ObjectQuery {
  /** Only objects whose (top) piece is this library component. */
  type?: string;
  /** Only objects whose (top) piece is a `piece`, `zone`, `die` or `counter`. */
  is?: string;
  /** Only objects whose visible data matches all these fields, compared as text. */
  where?: Record<string, string | number | boolean>;
  /** Only objects whose centre lies in this rectangle: `[x, y, width, height]` in mm. */
  region?: [number, number, number, number];
  /** List the pieces inside this stack instead of the objects on the table. */
  inside?: string;
  /** Only objects lying on this surface. */
  surface?: string;
  /** Show face-down data and the order of cards in piles. */
  reveal?: boolean;
  /** The player asking; `inside: "hand:<viewer>"` lists their own hand. */
  viewer?: string;
}

/** How the spots of each drop mode are named to agents. */
const SPOT_WORDS: Partial<Record<DropMode, string>> = {
  pile: 'piles',
  group: 'group spots (each holds any number of separate pieces)',
};

export function summarizePiece(piece: Piece, catalog: Catalog, reveal = false): PieceSummary {
  const type = catalog[piece.type];
  const data = piece.face === 'down' && !reveal ? backData(piece, catalog) : piece.data;
  return {
    id: piece.id,
    type: piece.type,
    is: type?.is ?? 'unknown',
    face: piece.face,
    ...(data ? { data } : {}),
    ...(piece.value !== undefined ? { value: piece.value } : {}),
  };
}

export function summarize(
  state: TableContents,
  catalog: Catalog,
  object: TableObject,
  reveal = false,
): ObjectSummary {
  const pieces = piecesOf(state, object);
  const top = pieces.at(-1)!;
  const layout = object.kind === 'stack' ? object.layout : undefined;
  return {
    id: object.id,
    kind: object.kind,
    pos: object.pos,
    rot: object.rot,
    size: objectSize(state, catalog, object),
    ...(object.locked ? { locked: true } : {}),
    top: summarizePiece(top, catalog, reveal),
    ...(object.kind === 'stack'
      ? {
          count: pieces.length,
          // A fan or spread shows every card's face, so its order is no secret.
          ...(reveal || layout
            ? { items: pieces.map((p) => summarizePiece(p, catalog, reveal)) }
            : {}),
        }
      : {}),
    ...(object.kind === 'piece' && object.parent ? { parent: object.parent } : {}),
    ...(object.snap ? { snap: object.snap } : {}),
    ...(object.surface ? { surface: object.surface } : {}),
    ...(layout && layout !== 'pile' ? { layout } : {}),
    // Marks are written on the face, so a face-down sheet keeps them to itself.
    ...(object.kind === 'piece' && object.marks && (reveal || object.face !== 'down')
      ? { marks: object.marks }
      : {}),
  };
}

/** Objects lying directly on the table, bottom to top. */
export function tableObjects(state: TableContents): TableObject[] {
  return Object.values(state.objects)
    .filter(onTable)
    .sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
}

export function queryObjects(
  state: TableContents,
  catalog: Catalog,
  query: ObjectQuery = {},
): ObjectSummary[] {
  let objects: TableObject[];
  const hand = handTarget(query.inside);
  if (hand !== undefined) {
    if (hand !== query.viewer) throw new Error('You can only look inside your own hand.');
    objects = handOf(state, hand);
  } else if (query.inside) {
    const stack = state.objects[query.inside];
    if (stack?.kind !== 'stack') throw new Error(`"${query.inside}" is not a stack.`);
    objects = stack.items.map((id) => state.objects[id]!);
  } else {
    objects = tableObjects(state).filter(
      (o) => query.surface === undefined || surfaceOf(o) === query.surface,
    );
  }
  return objects
    .map((o) => summarize(state, catalog, o, query.reveal === true || hand !== undefined))
    .filter((s) => {
      if (query.type && s.top.type !== query.type) return false;
      if (query.is && s.top.is !== query.is) return false;
      if (query.where && !matchesData(s.top.data, query.where)) return false;
      if (query.region) {
        const [x, y, w, h] = query.region;
        if (s.pos[0] < x || s.pos[0] > x + w || s.pos[1] < y || s.pos[1] > y + h) return false;
      }
      return true;
    });
}

/** A compact text description of the table, for a language model to read. */
export function describeTable(
  state: TableContents,
  catalog: Catalog,
  options: { reveal?: boolean; viewer?: string; surface?: string } = {},
): string {
  const { surface } = options;
  const shown = (o: TableObject) => surface === undefined || surfaceOf(o) === surface;
  const summaries = tableObjects(state)
    .filter(shown)
    .map((o) => summarize(state, catalog, o, options.reveal));
  const hands = handLines(state, catalog, options.viewer);
  const surfaces = [
    ...setupLines(state, surface),
    ...turnLines(state, surface, options.viewer),
    ...surfaceLines(state, surface),
  ];
  if (summaries.length === 0) {
    const empty =
      surface === undefined ? `Table "${state.table}" is empty.` : `Surface "${surface}" is empty.`;
    return [empty, ...surfaces, ...(hands.length ? ['', ...hands] : [])].join('\n');
  }
  const lines = [
    ...(surfaces.length ? [...surfaces, ''] : []),
    ...overviewLines(state, catalog, summaries, surface),
    ...stackLines(
      summaries.filter((s) => s.kind === 'stack'),
      catalog,
    ),
    ...pieceLines(
      summaries.filter((s) => s.kind === 'piece'),
      catalog,
    ),
  ];
  if (hands.length) lines.push(...hands, '');
  const spots = allSpots(state, catalog, surface);
  const targets = snapTargets(
    state,
    spots.filter((s) => !takesMarks(s.mode)),
  );
  if (targets.length) {
    lines.push(
      'Snap targets (use these as "to" in move, draw and deal; a spot number picks one spot):',
    );
    lines.push(...targets, '');
  }
  const sheets = markLines(
    state,
    catalog,
    spots.filter((s) => takesMarks(s.mode)),
    options.reveal === true,
  );
  if (sheets.length) {
    lines.push(
      'Stamp and text spots (use "mark" with "at" as one spot, such as "sheet/boxes/3", and "erase" to clear one):',
    );
    lines.push(...sheets);
  }
  return lines.join('\n').trimEnd();
}

/** Each stack with its top piece, and its pieces bottom to top when they are known. */
function stackLines(stacks: ObjectSummary[], catalog: Catalog): string[] {
  if (stacks.length === 0) return [];
  const lines = ['Piles (stacks):'];
  for (const s of stacks) {
    const top =
      s.top.face === 'down'
        ? `top face down${dataText(s.top.data)}`
        : `top: ${pieceText(s.top, catalog)}`;
    lines.push(`- ${s.id}: ${s.count} × ${typeName(s.top, catalog)}, ${top}${where(s)}`);
    if (s.items) {
      lines.push(
        `  bottom to top: ${s.items.map((p) => `${p.id}${dataText(p.data)}${p.face === 'down' ? ' (down)' : ''}`).join(', ')}`,
      );
    }
  }
  return [...lines, ''];
}

function pieceLines(pieces: ObjectSummary[], catalog: Catalog): string[] {
  if (pieces.length === 0) return [];
  return [
    'Pieces:',
    ...pieces.map((s) => `- ${s.id}: ${pieceText(s.top, catalog)}${where(s)}`),
    '',
  ];
}

/** The viewer's own hand in full, and how many pieces everyone else holds. */
function handLines(state: TableContents, catalog: Catalog, viewer: string | undefined): string[] {
  const lines: string[] = [];
  const own = viewer ? handOf(state, viewer) : [];
  if (own.length) {
    lines.push(`Your hand (hand:${viewer}; only you see these):`);
    for (const piece of own) {
      lines.push(`- ${piece.id}: ${pieceText(summarizePiece(piece, catalog, true), catalog)}`);
    }
  }
  const counts = Object.entries(handCounts(state)).filter(([player]) => player !== viewer);
  const others = counts.filter(([player]) => seatOfHand(player) === undefined);
  const waiting = counts.flatMap(([hand, count]) => {
    const seat = seatOfHand(hand);
    return seat === undefined ? [] : [`${seat} ${count}`];
  });
  if (waiting.length) {
    lines.push(`Waiting at empty seats for whoever sits there (hidden): ${waiting.join(', ')}`);
  }
  if (others.length) {
    lines.push(
      `Other players' hands (hidden; "hand:<player>" as "to" gives them pieces): ${others
        .map(([player, count]) => `${player} ${count}`)
        .join(', ')}`,
    );
  }
  return lines;
}

/** Spots grouped by their drop area, as `owner/target`. */
function byTarget(spots: SnapSpot[]): Map<string, SnapSpot[]> {
  const groups = new Map<string, SnapSpot[]>();
  for (const spot of spots) {
    const key = `${spot.owner}/${spot.target}`;
    groups.set(key, [...(groups.get(key) ?? []), spot]);
  }
  return groups;
}

/**
 * One line per stamp or text drop area, saying what is on each marked spot, unless
 * its piece lies face down and `reveal` is off.
 */
function markLines(
  state: TableContents,
  catalog: Catalog,
  spots: SnapSpot[],
  reveal: boolean,
): string[] {
  return [...byTarget(spots)].map(([key, group]) => {
    const first = group[0]!;
    // Spots come from pieces lying on the table, so the owner is one.
    const owner = pieceAt(state, first.owner)!;
    const spotWord = group.length === 1 ? 'spot' : 'spots';
    const kind =
      first.mode === 'text'
        ? `${group.length} text ${spotWord}`
        : `${group.length} stamp ${spotWord} (stamps ${stampNames(first, catalog)})`;
    if (owner.face === 'down' && !reveal) return `- ${key}: ${kind}, face down`;
    const marks = owner.marks ?? {};
    const marked: string[] = [];
    const empty: number[] = [];
    for (const spot of group) {
      const mark = marks[markKey(spot)];
      if (!mark) empty.push(spot.index!);
      else marked.push(`${spot.index}: ${'text' in mark ? JSON.stringify(mark.text) : mark.stamp}`);
    }
    const parts = [kind];
    if (marked.length) parts.push(`marked ${marked.join('; ')}`);
    parts.push(empty.length ? `empty ${ranges(empty)}` : 'none empty');
    return `- ${key}: ${parts.join(', ')}`;
  });
}

function stampNames(spot: SnapSpot, catalog: Catalog): string {
  return (
    stampsFor(spot, catalog)
      .map((t) => t.id)
      .join(', ') || 'none'
  );
}

/** One line per snap target on the table, saying which spots are taken and by what. */
function snapTargets(state: TableContents, spots: SnapSpot[]): string[] {
  return [...byTarget(spots)].map(([key, spots]) => {
    const first = spots[0]!;
    const accepts = first.accepts ? ` (accepts ${first.accepts.join(', ')})` : '';
    if (first.mode === 'bag') {
      const count = bagCounts(state)[first.ref] ?? 0;
      return `- ${key}${accepts}: a bag holding ${count} hidden pieces; "draw" with "from": "${key}" takes them out at random`;
    }
    if (first.area) {
      const held = occupants(state, first.ref).map((o) => o.id);
      const kind = first.mode === 'row' ? 'row, lined up left to right,' : 'free area';
      return (
        `- ${key}${accepts}: ${kind} of ${num(first.area[0])} × ${num(first.area[1])} mm ` +
        `centred at [${num(first.pos[0])}, ${num(first.pos[1])}]` +
        (held.length ? `, holding ${held.join(', ')}` : ', empty')
      );
    }
    const taken: string[] = [];
    const free: number[] = [];
    for (const spot of spots) {
      const held = occupants(state, spot.ref).map((o) => o.id);
      if (held.length) taken.push(`${spot.index}: ${held.join(', ')}`);
      else free.push(spot.index!);
    }
    const parts = [`${spots.length} ${SPOT_WORDS[first.mode] ?? 'spots'}`];
    if (taken.length) parts.push(`taken ${taken.join('; ')}`);
    parts.push(free.length ? `free ${ranges(free)}` : 'none free');
    return `- ${key}${accepts}: ${parts.join(', ')}`;
  });
}

/** `[0, 1, 2, 5]` as `0-2, 5`. */
function ranges(numbers: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < numbers.length; i++) {
    const start = numbers[i]!;
    while (numbers[i + 1] === numbers[i]! + 1) i++;
    out.push(numbers[i] === start ? String(start) : `${start}-${numbers[i]}`);
  }
  return out.join(', ');
}

function typeName(p: PieceSummary, catalog: Catalog): string {
  const name = catalog[p.type]?.name;
  return name ? `${name} (${p.type}, ${p.is})` : `${p.type} (${p.is})`;
}

function pieceText(p: PieceSummary, catalog: Catalog): string {
  const parts = [typeName(p, catalog)];
  if (p.face === 'down') parts.push('face down');
  else if (p.face === 'up' && p.data) parts.push('face up');
  if (p.value !== undefined) parts.push(`value ${p.value}`);
  return parts.join(', ') + dataText(p.data);
}

function dataText(data: Record<string, unknown> | undefined): string {
  if (!data || Object.keys(data).length === 0) return '';
  const fields = Object.entries(data)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
  return fields.length ? ` {${fields.join('; ')}}` : '';
}

/**
 * Whether data has every one of these values. Values compare as text, so `3`
 * finds a cost of `"3"` and `"3"` a cost of `3`, whatever kind the field is.
 */
function matchesData(
  data: Record<string, unknown> | undefined,
  wanted: Record<string, string | number | boolean>,
): boolean {
  const asText = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));
  return Object.entries(wanted).every(([key, value]) => asText(data?.[key]) === asText(value));
}

function where(s: ObjectSummary): string {
  const extras = [`at [${num(s.pos[0])}, ${num(s.pos[1])}]${s.surface ? ` on ${s.surface}` : ''}`];
  if (s.snap) extras.push(`in ${s.snap}`);
  if (s.layout) extras.push(`${s.layout === 'fan' ? 'fanned' : 'spread'} out`);
  if (s.rot) extras.push(`rotated ${s.rot}°`);
  if (s.locked) extras.push('locked');
  return ', ' + extras.join(', ');
}

function num(n: number): string {
  return String(Math.round(n * 10) / 10);
}
