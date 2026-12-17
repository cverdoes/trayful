// Running a setup's steps, one after another, through the same commands people use.
import {
  kitColorOf,
  sidesOf,
  type FaceSide,
  type KitColor,
  type PlannedStep,
  type SetupSurface,
} from '@trayful/formats/browser';
import { deckStackId, rows } from '../table/box.js';
import { applyCommand, type Command } from '../commands/index.js';
import { objectSize } from '../table/layout.js';
import { resolveSpots } from '../placement/snap.js';
import { handTarget, surfaceTarget } from '../table/refs.js';
import {
  onTable,
  piecesOf,
  withChanges,
  type Catalog,
  type Piece,
  type TableObject,
  type TableState,
} from '../table/state.js';
import { SetupError } from './error.js';

/** The player colours, and the colour of the kit each component is part of. */
export interface Kits {
  colors: KitColor[];
  of: ReadonlyMap<string, string>;
}

/** Runs setup steps one after another, keeping track of the objects they put in place. */
export class SetupRunner {
  /** Objects a step placed, or brought onto the table, such as dealt cards. */
  readonly used = new Set<string>();

  constructor(
    public state: TableState,
    private readonly catalog: Catalog,
    private readonly kits: Kits,
  ) {}

  addSurface(id: string, fields: Omit<SetupSurface, 'id'>): void {
    this.command({ type: 'addSurface', id, ...fields });
  }

  run(step: PlannedStep): void {
    const before = this.idsOnTable();
    if ('place' in step) this.place(step);
    else if ('deal' in step) this.deal(step.deal);
    else this.command({ type: 'shuffle', id: this.deckId(step.shuffle) });
    for (const id of this.idsOnTable()) if (!before.has(id)) this.used.add(id);
  }

  private deal({
    from,
    to,
    count,
    face,
    surface,
    round,
  }: Extract<PlannedStep, { deal: unknown }>['deal']): void {
    const deck = this.deckId(from);
    if (round) {
      this.command({ type: 'deal', from: deck, to: round, count, face });
      return;
    }
    const where = on(to, surface);
    const spots =
      typeof to === 'string' && !surfaceTarget(to) && handTarget(to) === undefined
        ? resolveSpots(this.state, this.catalog, to)
        : [];
    if (spots.length <= 1) {
      this.command({ type: 'draw', from: deck, count, to, face, ...where });
      return;
    }
    // Dealing to a whole snap target puts one card on each of its first spots.
    if (count > spots.length) {
      throw new SetupError(
        `"${String(to)}" has ${spots.length} spots; cannot deal ${count} cards.`,
      );
    }
    const places = spots.slice(0, count).map((s) => s.ref);
    this.command({ type: 'deal', from: deck, to: places, face });
  }

  private place(step: Extract<PlannedStep, { place: unknown }>): void {
    const ids = this.placeIds(step.place);
    // Setups arrange boards too, so locks only apply again once they are placed.
    const locked = ids.filter((id) => this.state.objects[id]!.locked);
    for (const id of locked) this.setupOnlyEdit(id, { locked: undefined });

    // Lay the pieces out in a row centred on the first, then move the row into place.
    const sized = ids.map((id) => ({
      id,
      size: objectSize(this.state, this.catalog, this.state.objects[id]!),
    }));
    const first = sized[0]!.size;
    for (const [id, pos] of rows(sized, [-first[0] / 2, -first[1] / 2], Infinity)) {
      this.setupOnlyEdit(id, { pos, snap: undefined });
    }
    this.command({ type: 'move', ids, to: step.at, ...on(step.at, step.surface) });

    for (const id of ids) {
      // Set directly: a setup may lay out at an angle what players cannot turn.
      if (step.rot !== undefined) this.setupOnlyEdit(id, { rot: step.rot });
      if (step.face) this.setFace(this.state.objects[id]!, step.face);
      if (step.shuffle) this.command({ type: 'shuffle', id });
    }
    for (const id of step.lock ? ids : locked) this.setupOnlyEdit(id, { locked: true });
    for (const id of ids) this.used.add(id);
  }

  private command(command: Command): void {
    this.state = applyCommand(this.state, command, this.catalog);
  }

  /**
   * Changes an object directly, around the commands (decision 5), for what a setup
   * may do that players may not: lay out at an angle, set locks, turn pieces over.
   */
  private setupOnlyEdit(id: string, changes: Partial<TableObject>): void {
    const next = withChanges(this.state.objects[id]!, changes);
    this.state = { ...this.state, objects: { ...this.state.objects, [id]: next } };
  }

  private idsOnTable(): Set<string> {
    return new Set(
      Object.values(this.state.objects)
        .filter(onTable)
        .map((o) => o.id),
    );
  }

  private deckId(name: string): string {
    const id = deckStackId(name);
    if (this.state.objects[id]?.kind !== 'stack') {
      throw new SetupError(`Deck "${name}" is not on the table any more.`);
    }
    return id;
  }

  /** The table objects a `place` reference names, taking single cards out of their decks. */
  private placeIds(ref: Extract<PlannedStep, { place: unknown }>['place']): string[] {
    if (typeof ref !== 'string')
      return 'kit' in ref ? this.kitIds(ref.kit) : [this.deckId(ref.deck)];
    const object = this.state.objects[ref];
    if (object) {
      if (object.kind === 'piece' && object.parent) {
        this.command({ type: 'take', id: ref, to: this.state.objects[object.parent]!.pos });
      }
      return [ref];
    }
    const loose = Object.values(this.state.objects)
      .filter((o): o is Piece => o.kind === 'piece' && !o.parent)
      .sort((a, b) => a.z - b.z);
    // Every piece of a component, or else those whose ids start with it, such as `worker.red`.
    let found = loose.filter((o) => o.type === ref);
    if (found.length === 0) found = loose.filter((o) => o.id.startsWith(`${ref}.`));
    if (found.length === 0) throw new SetupError(`No "${ref}" left to place.`);
    return found.map((o) => o.id);
  }

  /** The loose pieces of a player's kit that no step has placed yet. */
  private kitIds(name: string): string[] {
    const color = kitColorOf(name, this.kits.colors);
    if (color === undefined) throw new SetupError(`"${name}" is not a player colour.`);
    const found = Object.values(this.state.objects)
      .filter((o) => o.kind === 'piece' && !o.parent && !this.used.has(o.id))
      .filter((o) => this.kits.of.get(o.id) === color)
      .sort((a, b) => a.z - b.z);
    if (found.length === 0) throw new SetupError(`Nothing of the ${color} kit is left to place.`);
    return found.map((o) => o.id);
  }

  private setFace(object: TableObject, face: FaceSide): void {
    for (const piece of piecesOf(this.state, object)) {
      if (piece.face === face) continue;
      const type = this.catalog[piece.type];
      if (!type || sidesOf(type) !== 2) {
        throw new SetupError(`"${piece.id}" has only one side.`);
      }
      this.setupOnlyEdit(piece.id, { face });
    }
  }
}

/**
 * The surface a step names for its position, which only goes with a position: a
 * place named by a string says its own surface.
 */
function on(target: [number, number] | string, surface: string | undefined): { surface?: string } {
  if (surface === undefined) return {};
  if (typeof target === 'string')
    throw new SetupError(`"surface" goes with an [x, y] position, not with "${target}".`);
  return { surface };
}
