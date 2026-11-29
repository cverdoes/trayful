// Which pictures an image export holds and what they are called: one per design and side.
import { sidesOf, type ComponentType } from '@trayful/formats/browser';
import type { Sides } from './options';
import { isChosen, type Design, type Spec } from './selection';
import type { ZipEntry } from './zip';

/** One picture to draw: a design's front or back. */
export interface ImageJob {
  /** Its path in the archive: `<component>/<design>.png`, with `-front` or `-back` for two sides. */
  name: string;
  spec: Spec;
  type: ComponentType;
  face: 'up' | 'down';
}

/**
 * The pictures to draw for the chosen designs, in inventory order: one per design,
 * however many copies the box holds, since every copy looks the same.
 */
export function imageJobs(
  designs: readonly Design[],
  types: Readonly<Record<string, ComponentType>>,
  only: readonly string[] | undefined,
  sides: Sides,
): ImageJob[] {
  return designs
    .filter((design) => isChosen(design, only))
    .flatMap((design) => {
      const type = types[design.type];
      if (!type) return [];
      const spec = design.copies[0]!;
      const base = `${type.id}/${design.id}`;
      if (sidesOf(type) === 1)
        return sides === 'backs' ? [] : [{ name: `${base}.png`, spec, type, face: 'up' as const }];
      const front = { name: `${base}-front.png`, spec, type, face: 'up' as const };
      const back = { name: `${base}-back.png`, spec, type, face: 'down' as const };
      if (sides === 'fronts') return [front];
      return sides === 'backs' ? [back] : [front, back];
    });
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/** The components whose backs are all one and the same picture, drawn more than once. */
function sharedBacks(drawn: readonly { job: ImageJob; data: Uint8Array }[]): Set<string> {
  const backs = new Map<string, Uint8Array[]>();
  for (const { job, data } of drawn) {
    if (job.face !== 'down') continue;
    const ofType = backs.get(job.type.id);
    if (ofType) ofType.push(data);
    else backs.set(job.type.id, [data]);
  }
  const shared = [...backs].filter(
    ([, all]) => all.length > 1 && all.every((data) => sameBytes(data, all[0]!)),
  );
  return new Set(shared.map(([type]) => type));
}

/**
 * The files for the archive. When every back of a component is the same picture,
 * as most decks' are, it is stored once as `<component>/back.png`.
 */
export function archiveFiles(drawn: readonly { job: ImageJob; data: Uint8Array }[]): ZipEntry[] {
  const shared = sharedBacks(drawn);
  const files = new Map<string, Uint8Array>();
  for (const { job, data } of drawn) {
    const name =
      job.face === 'down' && shared.has(job.type.id) ? `${job.type.id}/back.png` : job.name;
    if (!files.has(name)) files.set(name, data);
  }
  return [...files].map(([name, data]) => ({ name, data }));
}
