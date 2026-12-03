// Checks that a setup's steps refer to components, decks and drop areas that exist.
import type { ComponentSpec, ResolvedType } from './resolved.js';
import { planSetup, playerRange, type PlannedStep } from './setup-plan.js';
import type { SetupFile, SnapTarget } from '../schemas/index.js';
import type { Problem } from '../diagnostics.js';
import { kitColorOf, type KitColor } from './kits.js';

/** What setups may refer to, as loaded from the libraries and the inventory. Read only. */
export interface Known {
  readonly types: Readonly<Record<string, ResolvedType>>;
  readonly components: readonly ComponentSpec[];
  readonly decks: Readonly<Record<string, readonly string[]>>;
  /** Types and decks that failed validation. References to them are not reported again. */
  readonly brokenTypes: ReadonlySet<string>;
  readonly brokenDecks: ReadonlySet<string>;
  /** The player colours, which `kit` places name. */
  readonly kitColors: readonly KitColor[];
}

/**
 * Problems with a setup, at paths in its file. A setup for a range of player counts
 * is checked for each, and a problem only some counts have says which.
 */
export function setupProblems(setup: SetupFile, known: Known): Problem[] {
  const range = playerRange(setup);
  const counts = range ? countsIn(range.min, range.max) : [undefined];
  const found = new Map<string, { problem: Problem; counts: (number | undefined)[] }>();
  for (const players of counts) {
    for (const problem of planProblems(setup, players, known)) {
      const key = JSON.stringify([problem.path, problem.message]);
      const entry = found.get(key) ?? { problem, counts: [] };
      entry.counts.push(players);
      found.set(key, entry);
    }
  }
  return [...found.values()].map(({ problem, counts: some }) =>
    some.length === counts.length
      ? problem
      : { ...problem, message: `With ${countWords(some)} players: ${problem.message}` },
  );
}

/** The counts from `min` to `max`, or just `min` when the range is upside down. */
function countsIn(min: number, max: number): number[] {
  return Array.from({ length: Math.max(1, max - min + 1) }, (_, i) => min + i);
}

/** Counts in words, such as `3`, `3 or 4` or `2, 3 or 4`. */
function countWords(counts: (number | undefined)[]): string {
  const words = counts.map(String);
  return words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} or ${words.at(-1)!}`;
}

function planProblems(setup: SetupFile, players: number | undefined, known: Known): Problem[] {
  const plan = planSetup(setup, players === undefined ? {} : { players });
  return [
    ...plan.problems,
    ...plan.steps.flatMap(({ step, index }) =>
      stepProblems(step, known).map((p) => ({ ...p, path: ['steps', index, ...p.path] })),
    ),
  ];
}

/** Problems with one planned setup step, at paths inside the step. */
function stepProblems(step: PlannedStep, known: Known): Problem[] {
  if ('place' in step) return placeProblems(step, known);
  if ('deal' in step) {
    return [
      ...deckProblems(step.deal.from, ['deal', 'from'], known),
      ...targetProblems(step.deal.to, ['deal', 'to'], known),
    ];
  }
  return deckProblems(step.shuffle, ['shuffle'], known);
}

function placeProblems(step: Extract<PlannedStep, { place: unknown }>, known: Known): Problem[] {
  const ref = step.place;
  const problems: Problem[] = [];
  if (typeof ref === 'string') {
    const exists =
      known.types[ref] !== undefined ||
      known.brokenTypes.has(ref) ||
      known.components.some((c) => c.id === ref || c.id.startsWith(`${ref}.`));
    if (!exists) {
      problems.push({
        path: ['place'],
        message: `"${ref}" is not a component in the library or the inventory.`,
      });
    }
  } else if ('kit' in ref) {
    if (kitColorOf(ref.kit, known.kitColors) === undefined)
      problems.push({ path: ['place', 'kit'], message: kitMessage(ref.kit, known.kitColors) });
  } else {
    problems.push(...deckProblems(ref.deck, ['place', 'deck'], known));
  }
  if (step.shuffle && (typeof ref === 'string' || 'kit' in ref))
    problems.push({ path: ['shuffle'], message: 'Only a deck can be shuffled.' });
  return [...problems, ...targetProblems(step.at, ['at'], known)];
}

function kitMessage(name: string, colors: readonly KitColor[]): string {
  if (colors.length === 0)
    return 'There are no player colours to place kits of. List them as "playerColors" in trayful.yaml.';
  const list = colors.map((c) => c.color).join(', ');
  return `"${name}" is not a player colour. Name one of ${list}, or its number from 1.`;
}

function deckProblems(name: string, path: (string | number)[], known: Known): Problem[] {
  if (known.decks[name] || known.brokenDecks.has(name)) return [];
  return [{ path, message: `Unknown deck "${name}".` }];
}

/** A position needs no checking; a snap target reference must exist. */
function targetProblems(
  target: string | [number, number],
  path: (string | number)[],
  known: Known,
): Problem[] {
  if (typeof target !== 'string' || target.startsWith('hand:')) return [];
  if (target.startsWith('surface:')) return [];
  const message = targetProblem(target, known);
  return message ? [{ path, message }] : [];
}

/** Checks a `piece/area[/index]` reference, where piece is one in the inventory, or a library component with one in it. */
function targetProblem(ref: string, known: Known): string | undefined {
  const [owner, targetId, index, ...rest] = ref.split('/');
  if (!owner || !targetId || rest.length > 0) {
    return `"${ref}" should look like "board/target" or "board/target/index".`;
  }
  const component = known.components.find((c) => c.id === owner);
  const ofType = known.components.filter((c) => c.type === owner);
  const typeId = component?.type ?? (ofType.length > 0 ? owner : undefined);
  if (!typeId) {
    if (known.brokenTypes.has(owner)) return undefined;
    return `"${owner}" is not in the inventory.`;
  }
  if (!component && ofType.length > 1) {
    return `There are ${ofType.length} "${owner}" components; use the id of one, such as "${ofType[0]!.id}".`;
  }
  const target = known.types[typeId]?.container?.find((t) => t.id === targetId);
  if (!target) return `"${typeId}" has no drop area "${targetId}".`;
  return index === undefined ? undefined : spotProblem(target, index);
}

function spotProblem(target: SnapTarget, index: string): string | undefined {
  const spots = snapSpotCount(target);
  const i = Number(index);
  if (spots === undefined)
    return `Drop area "${target.id}" is a free area and has no numbered spots.`;
  if (!Number.isInteger(i) || i < 0 || i >= spots) {
    return `Spot ${index} is out of range; "${target.id}" has spots 0 to ${spots - 1}.`;
  }
  return undefined;
}

/** Number of numbered spots in a drop area, or undefined for free areas. */
export function snapSpotCount(target: SnapTarget): number | undefined {
  if (target.grid) return target.grid.cols * target.grid.rows;
  if (target.points) return target.points.length;
  return undefined;
}
