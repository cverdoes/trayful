// Which parts of a component change between its variants: those that read a
// field, so each variant fills them in its own way. Pure, so what counts can be tested.
import { PLAYER_FIELD, type ComponentType, type FieldType } from '@trayful/formats/browser';
import type { BoxComponent } from './api';
import { editType, fieldFromSpec, getIn, itemsOf, setIn, type Path, type Side } from './edit';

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

/** The kinds of value a property can be made to vary by: a colour, a text or a picture. */
export type VaryKind = Extract<FieldType, 'color' | 'string' | 'image'>;

const SUGGESTED: Record<VaryKind, string> = { color: 'colour', string: 'text', image: 'art' };

/** A name for the field a property is made to vary by, which no field of the type has yet. */
export function varyName(type: ComponentType, kind: VaryKind): string {
  const taken = new Set(Object.keys(type.fields ?? {}));
  const base = SUGGESTED[kind];
  const numbered = (n: number) => (n === 1 ? base : `${base}${n}`);
  let n = 1;
  while (taken.has(numbered(n))) n++;
  return numbered(n);
}

/** A typed name as a field name: letters, digits and `_`, not starting with a digit. */
export function asFieldName(text: string): string {
  const name = text.trim().replaceAll(/\W+/g, '_');
  return /^\d/.test(name) ? `_${name}` : name;
}

/**
 * The type with the value at a path made to vary by a field: the value becomes
 * `{{name}}`, and a field of that name is declared, its default the value it had,
 * so every variant looks as before until it is given one of its own. A field the
 * type already has is used as it is.
 */
export function withVaried(
  type: ComponentType,
  path: Path,
  name: string,
  kind: VaryKind,
): ComponentType {
  if (type.fields?.[name] !== undefined) return editType(type, path, `{{${name}}}`);
  const current = getIn(type, path);
  const kept = typeof current === 'string' && current !== '';
  const field = fieldFromSpec({
    type: kind,
    values: [],
    optional: !kept,
    ...(kept && { default: current }),
  });
  return editType(setIn(type, ['fields', name], field), path, `{{${name}}}`);
}
