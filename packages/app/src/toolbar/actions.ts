import { surfaceOf, type Command, type TableObject, type TableContents } from '@trayful/core';
import {
  rotationStep,
  sidesOf,
  stepValue,
  valuesOf,
  type ComponentType,
  type Control,
} from '@trayful/formats/browser';
import { dealAction, dealHands } from './deal';
import { drawAction } from './draw';
import { selectedBagDraw } from '../table/bags';
import { lookAction } from '../table/looking';
import { landing } from '../table/drops';
import { objectSize, typeOf, type Types } from '../render/geometry';
import { useStore } from '../store';

/** What the toolbar and keyboard can do with the current selection. */
export interface Actions {
  flip?: () => void;
  rotateLeft?: () => void;
  rotateRight?: () => void;
  shuffle?: () => void;
  roll?: () => void;
  draw?: () => void;
  /** Deals from the selected pile into everyone's hands, after asking how many each. */
  deal?: () => void;
  /** Looks through the selected pile in private, after asking how much of it. */
  look?: () => void;
  /** Cycles the selected stacks through pile, fan and spread. */
  layout?: () => void;
  layoutLabel: 'Fan' | 'Spread' | 'Pile';
  lock?: () => void;
  increment?: () => void;
  decrement?: () => void;
  lockLabel: 'Lock' | 'Unlock';
}

const NO_ACTIONS: Actions = { lockLabel: 'Lock', layoutLabel: 'Fan' };
const NEXT_LAYOUT = { pile: 'fan', fan: 'spread', spread: 'pile' } as const;
const LAYOUT_LABEL = { pile: 'Pile', fan: 'Fan', spread: 'Spread' } as const;

/** Works out which actions apply to the selected objects. */
export function selectionActions(): Actions {
  return actionsOn(useStore.getState().selection);
}

/**
 * Works out which actions a key press applies to: the object under the pointer,
 * or the selection when nothing is hovered or the hovered object is selected.
 */
export function keyActions(): Actions {
  const { selection, hovered } = useStore.getState();
  return actionsOn(keyTargets(selection, hovered));
}

/** What a key acts on, so a card can be flipped by pointing at it without selecting it first. */
export function keyTargets(selection: string[], hovered: string | undefined): string[] {
  return hovered && !selection.includes(hovered) ? [hovered] : selection;
}

function actionsOn(ids: string[]): Actions {
  const { table, view, command, me, players, send } = useStore.getState();
  if (!table || !view) return NO_ACTIONS;
  const actions = actionsFor(table, view.types, ids, command);
  const deal = dealAction(table, ids, dealHands(table, players, me?.player?.id), command);
  const look = lookAction(table, ids, me?.player?.id, send);
  // A bag on the piece draws when nothing else would.
  const bag = actions.draw ? undefined : selectedBagDraw(table, view.types, ids, me?.player?.id);
  return { ...actions, deal, look, ...(bag ? { draw: () => command(bag) } : {}) };
}

/** The actions for some objects on a table. Each action sends one command per kind of object. */
export function actionsFor(
  table: TableContents,
  types: Types,
  selection: string[],
  command: (command: Command) => void,
): Actions {
  const objects = selection
    .map((id) => table.objects[id])
    .filter((o): o is TableObject => o !== undefined);
  if (objects.length === 0) return NO_ACTIONS;
  const has = (test: (type: ComponentType) => boolean) => (o: TableObject) => {
    const type = typeOf(table, types, o);
    return type !== undefined && test(type);
  };
  const unlocked = objects.filter((o) => !o.locked);
  const stacks = unlocked.filter((o) => o.kind === 'stack');
  const turning = unlocked.filter(has((t) => rotationStep(t) !== undefined));
  const counters = objects.filter((o) => o.kind === 'piece' && has(controls('step'))(o));
  const allLocked = unlocked.length === 0;
  const next = NEXT_LAYOUT[stacks[0]?.kind === 'stack' ? (stacks[0].layout ?? 'pile') : 'pile'];

  /** An action that sends the commands `make` gives, or none when there is nothing to act on. */
  const when = (list: TableObject[], make: (list: TableObject[]) => Command[]) =>
    list.length ? () => make(list).forEach(command) : undefined;
  const ids = (list: TableObject[]) => list.map((o) => o.id);
  const step = (by: number) => (list: TableObject[]) =>
    list.map((o): Command => ({ type: 'setValue', id: o.id, value: stepped(types, o, by) }));

  return {
    flip: when(unlocked.filter(has((t) => sidesOf(t) === 2)), (list) => [
      { type: 'flip', ids: ids(list) },
    ]),
    rotateLeft: when(turning, (list) => [{ type: 'rotate', ids: ids(list), steps: -1 }]),
    rotateRight: when(turning, (list) => [{ type: 'rotate', ids: ids(list), steps: 1 }]),
    shuffle: when(stacks, (list) => list.map((o) => ({ type: 'shuffle', id: o.id }))),
    roll: when(
      objects.filter((o) => o.kind === 'piece' && has(controls('roll'))(o)),
      (list) => list.map((o) => ({ type: 'roll', id: o.id })),
    ),
    draw:
      stacks.length === 1
        ? drawAction(drawBeside(table, types, stacks[0]!), stacks[0]!.items.length, command)
        : undefined,
    layout: when(stacks, (list) => list.map((o) => ({ type: 'layout', id: o.id, layout: next }))),
    layoutLabel: LAYOUT_LABEL[next],
    lock: () => command({ type: 'lock', ids: ids(objects), locked: !allLocked }),
    increment: when(counters, step(1)),
    decrement: when(counters, step(-1)),
    lockLabel: allLocked ? 'Unlock' : 'Lock',
  };
}

/** Deals the top card of a pile just to the right of it, on the pile's surface. */
function drawBeside(
  table: TableContents,
  types: Types,
  stack: TableObject,
): Extract<Command, { type: 'draw' }> {
  const [w] = objectSize(table, types, stack);
  const beside: [number, number] = [stack.pos[0] + w + 4, stack.pos[1]];
  return { type: 'draw', from: stack.id, ...landing(beside, surfaceOf(stack)) };
}

/** Whether a die or counter has a control. */
const controls = (control: Control) => (type: ComponentType) =>
  valuesOf(type)?.controls.includes(control) ?? false;

/** A counter's value stepped up or down, within its values. */
function stepped(types: Types, object: TableObject, by: number): string | number {
  const piece = object.kind === 'piece' ? object : undefined;
  const spec = piece && types[piece.type] && valuesOf(types[piece.type]!);
  return spec ? stepValue(spec, piece.value, by) : 0;
}
