import type { ComponentType } from '@trayful/formats/browser';
import { describe, expect, it } from 'vitest';
import { archiveFiles, imageJobs } from '../../src/print/exportImages';
import { designsOf, type Spec } from '../../src/print/selection';

const types: Record<string, ComponentType> = {
  card: { id: 'card', size: [63, 88], is: 'piece', flippable: true },
  coin: { id: 'coin', size: 20, is: 'piece' },
};
const specs: Spec[] = [
  { id: 'card.harvest.1', type: 'card', data: { title: 'Harvest' } },
  { id: 'card.harvest.2', type: 'card', data: { title: 'Harvest' } },
  { id: 'card.storm', type: 'card', data: { title: 'Storm' } },
  { id: 'coin', type: 'coin', data: {} },
  { id: 'ghost', type: 'ghost', data: {} },
];
const designs = designsOf(specs);
const names = (sides: 'both' | 'fronts' | 'backs', only?: string[]) =>
  imageJobs(designs, types, only, sides).map((job) => job.name);

describe('imageJobs', () => {
  it('draws each side of each design once, however many copies there are', () => {
    expect(names('both')).toEqual([
      'card/card.harvest-front.png',
      'card/card.harvest-back.png',
      'card/card.storm-front.png',
      'card/card.storm-back.png',
      'coin/coin.png',
    ]);
  });

  it('draws only the sides and designs chosen', () => {
    expect(names('fronts', ['card.storm', 'coin'])).toEqual([
      'card/card.storm-front.png',
      'coin/coin.png',
    ]);
    expect(names('backs')).toEqual(['card/card.harvest-back.png', 'card/card.storm-back.png']);
  });
});

describe('archiveFiles', () => {
  const bytes = (...values: number[]) => new Uint8Array(values);
  const jobs = imageJobs(designs, types, undefined, 'both');
  const drawn = (backs: [Uint8Array, Uint8Array]) =>
    jobs.map((job) => {
      const back = job.spec.id === 'card.storm' ? backs[1] : backs[0];
      return { job, data: job.face === 'down' ? back : bytes(9) };
    });

  it('keeps one back for a component whose backs are all alike', () => {
    expect(archiveFiles(drawn([bytes(1, 2), bytes(1, 2)])).map((f) => f.name)).toEqual([
      'card/card.harvest-front.png',
      'card/back.png',
      'card/card.storm-front.png',
      'coin/coin.png',
    ]);
  });

  it('keeps every back when they differ', () => {
    expect(archiveFiles(drawn([bytes(1, 2), bytes(1, 3)])).map((f) => f.name)).toContain(
      'card/card.storm-back.png',
    );
  });
});
