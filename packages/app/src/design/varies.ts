// Which parts of a component change between its variants: those that read a
// field, so each variant fills them in its own way. Pure, so what counts can be tested.
import { PLAYER_FIELD, type ComponentType } from '@trayful/formats/browser';
import type { BoxComponent } from './api';
import { getIn, itemsOf, type Path, type Side } from './edit';

/** Whether text reads a field, as `{{name}}`. */
const templated = (value: unknown): value is string =>
  typeof value === 'string' && value.includes('{{');

/** How a value changes between variants: by a field, by the player's colour, or not at all. */
export type Varies = 'field' | 'player' | undefined;

/**
 * How the value at a path changes between variants: a template, a label's field,
 * or an image whose tile each component picks. A template of nothing but the
 * player's colour changes by player.
 */
export function variesAt(type: ComponentType, path: Path): Varies {
  const value = getIn(type, path);
  if (templated(value)) return value.trim() === `{{${PLAYER_FIELD}}}` ? 'player' : 'field';
  if (path.at(-1) === 'field' && typeof value === 'string' && value) return 'field';
  if (path.at(-1) === 'image' && getIn(value, ['tile']) === 'instance') return 'field';
  return undefined;
}

/** Every string anywhere in a value, however deep. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(value).flatMap(strings);
}

/** Whether any of a side's labels (or, with `labels` false, its other layers) reads a field. */
export function itemsVary(type: ComponentType, side: Side, labels: boolean): boolean {
  return itemsOf(type, side)
    .filter((item) => Boolean(item.label) === labels)
    .some((item) => Boolean(item.label?.field) || strings(item.layer).some(templated));
}

/**
 * Whether the component is drawn in its player's colour but none of it in the box
 * has one: it is in no player kit, so it is drawn grey. Before the box holds any
 * of it, nothing is said.
 */
export function playerless(type: ComponentType, components: readonly BoxComponent[]): boolean {
  const mine = components.filter((c) => c.type === type.id);
  return mine.length > 0 && mine.every((c) => c.data[PLAYER_FIELD] === undefined);
}
