// Which components go on the sheets: the designs the designer ticked, and how many copies of each.
import type { ComponentType } from '@trayful/formats/browser';
import type { Copies } from './options';

/** One physical component, as `/api/components` lists it from the inventory. */
export interface Spec {
  /** `component`, `component.row` or `component.row.copy`, e.g. `action-card.harvest.2`. */
  id: string;
  type: string;
  data: Record<string, string | number | boolean>;
  deck?: string;
}

/** The copies of one design: the same component type with the same field values. */
export interface Design {
  /** The part of its copies' ids they share, e.g. `action-card.harvest`. */
  id: string;
  type: string;
  deck?: string;
  copies: Spec[];
}

/** The longest run of dot-separated parts that every id starts with. */
function sharedPrefix(ids: readonly string[]): string {
  const [first, ...rest] = ids.map((id) => id.split('.'));
  let length = first!.length;
  for (const parts of rest) {
    while (length > 0 && parts.slice(0, length).join('.') !== first!.slice(0, length).join('.')) {
      length--;
    }
  }
  return length > 0 ? first!.slice(0, length).join('.') : ids[0]!;
}

/** Field values in a fixed order, so two copies compare equal however their keys were written. */
function designKey(spec: Spec): string {
  const fields = Object.entries(spec.data).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([spec.type, spec.deck ?? null, fields]);
}

/** Groups the box into designs, in the order the inventory lists them. */
export function designsOf(specs: readonly Spec[]): Design[] {
  const byKey = new Map<string, Spec[]>();
  for (const spec of specs) {
    const key = designKey(spec);
    const copies = byKey.get(key);
    if (copies) copies.push(spec);
    else byKey.set(key, [spec]);
  }
  return [...byKey.values()].map((copies) => ({
    id: sharedPrefix(copies.map((c) => c.id)),
    type: copies[0]!.type,
    deck: copies[0]!.deck,
    copies,
  }));
}

/** Whether `only` (design ids, component ids or deck names) names the design; no list names all. */
export function isChosen(design: Design, only: readonly string[] | undefined): boolean {
  if (!only) return true;
  return only.some((name) => name === design.id || name === design.type || name === design.deck);
}

/** The components to print, in inventory order: every copy, or the first of each design. */
export function chosenComponents(
  designs: readonly Design[],
  only: readonly string[] | undefined,
  copies: Copies,
): Spec[] {
  return designs
    .filter((design) => isChosen(design, only))
    .flatMap((design) => (copies === 'every' ? design.copies : design.copies.slice(0, 1)));
}

/**
 * The shortest `only` list for a set of ticked designs: nothing when every design is
 * ticked, a component id when all its designs are, and design ids for the rest.
 */
export function onlyFor(
  designs: readonly Design[],
  ticked: ReadonlySet<string>,
): string[] | undefined {
  if (designs.every((design) => ticked.has(design.id))) return undefined;
  const only: string[] = [];
  const types = [...new Set(designs.map((design) => design.type))];
  for (const type of types) {
    const ofType = designs.filter((design) => design.type === type);
    const tickedOfType = ofType.filter((design) => ticked.has(design.id));
    if (tickedOfType.length === ofType.length) only.push(type);
    else only.push(...tickedOfType.map((design) => design.id));
  }
  return only;
}

/** Whether a design's id, its component's name or any of its field values holds the search text. */
export function matchesSearch(
  design: Design,
  type: Pick<ComponentType, 'name'> | undefined,
  search: string,
): boolean {
  const text = search.trim().toLowerCase();
  if (!text) return true;
  const values = [
    design.id,
    type?.name ?? '',
    ...Object.values(design.copies[0]!.data).map(String),
  ];
  return values.some((value) => value.toLowerCase().includes(text));
}
