// What a setup leaves unused: piled up, and laid out in rows by kit below its layout.
import type { ResolvedProject } from '@trayful/formats';
import { BOX_WIDTH, groupedRows, MARGIN, type Sized } from '../table/box.js';
import { boundsOf, extentOf, objectSize } from '../table/layout.js';
import { pileId, pileUp } from '../table/piles.js';
import { CENTRE, surfaceOf } from '../table/surfaces.js';
import { onTable, withChanges, type TableState } from '../table/state.js';

/**
 * Piles up the copies the setup did not use, and moves everything it did not use
 * into rows below the setup's layout on the Centre.
 */
export function tidyLeftovers(
  state: TableState,
  project: ResolvedProject,
  used: ReadonlySet<string>,
): TableState {
  const top = Object.values(state.objects).filter((o) => onTable(o) && surfaceOf(o) === CENTRE);
  const placed = top.filter((o) => used.has(o.id));
  const objects = { ...state.objects };
  const unused = top.filter((o) => !used.has(o.id)).sort((a, b) => a.z - b.z);
  const leftover = pileUp(
    objects,
    project,
    unused.map((o) => o.id),
  );
  if (leftover.length === 0) return { ...state, objects };
  const tidied = { ...state, objects };
  const sized = leftover.map((id) => ({
    id,
    size: objectSize(tidied, project.types, objects[id]!),
  }));
  const box = placed.length ? boundsOf(state, project.types, placed) : undefined;
  const origin: [number, number] = box ? [box.x0, box.y1 + MARGIN] : [0, 0];
  const width = box ? Math.max(BOX_WIDTH, extentOf(box)[0]) : BOX_WIDTH;
  for (const [id, pos] of groupedRows(byKit(sized, kitsOf(project)), origin, width)) {
    objects[id] = withChanges(objects[id]!, { pos, snap: undefined });
  }
  return tidied;
}

/** The colour of the kit each component, and each pile of a kit's copies, is part of. */
export function kitsOf(project: ResolvedProject): ReadonlyMap<string, string> {
  return new Map(
    project.components.flatMap((c) =>
      c.kit
        ? [
            [c.id, c.kit],
            [pileId(c), c.kit],
          ]
        : [],
    ),
  );
}

/** Objects outside any kit, then each kit's, in the order their colours first come. */
export function byKit(items: Sized[], kits: ReadonlyMap<string, string>): Sized[][] {
  const groups = new Map<string, Sized[]>([['', []]]);
  for (const item of items) {
    const kit = kits.get(item.id) ?? '';
    const group = groups.get(kit) ?? [];
    group.push(item);
    groups.set(kit, group);
  }
  return [...groups.values()];
}
