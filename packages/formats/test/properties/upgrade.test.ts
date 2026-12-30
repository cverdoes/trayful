import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AssetCollector, typesByBase, upgradeType } from '../../src/loading/upgrade.js';
import {
  ComponentType,
  LEGACY_PRIMITIVES,
  LegacyComponentType,
  type Layer,
} from '../../src/schemas/index.js';
import { expectSameLook, type Data } from '../components/legacy-look.js';

/**
 * Old projects open in the current format looking exactly as they did: random old
 * types, drawn the way the first format's renderer drew them, match their upgrades.
 */

const PALETTE = { ink: '#222', paper: '#fffbe8', red: '#c00' };

const colorArb = fc.constantFrom('ink', 'paper', 'red', '#0a0', '{{colour}}', '{{missing}}');
const textArb = fc.constantFrom('{{name}}', 'Fixed', 'Hi {{name}}', '{{missing}}', '');
const whenArb = fc.constantFrom('{{art}}', '{{name}}', 'false', '0', 'yes');
const vecArb = fc.tuple(fc.integer({ min: -20, max: 60 }), fc.integer({ min: -20, max: 60 }));
const sizeArb = fc.oneof(
  fc.integer({ min: 1, max: 120 }),
  fc.tuple(fc.integer({ min: 1, max: 120 }), fc.integer({ min: 1, max: 120 })),
);

/** Placement, often left out: a plain layer is what the upgrade turns into a face's own. */
const commonArb = fc.oneof(
  fc.constant({}),
  fc.record(
    {
      at: vecArb,
      rotate: fc.integer({ min: -180, max: 180 }),
      opacity: fc.double({ min: 0, max: 1, noNaN: true }),
      when: whenArb,
    },
    { requiredKeys: [] },
  ),
);

const layerArb: fc.Arbitrary<Layer> = fc.oneof(
  fc
    .tuple(
      commonArb,
      fc.record(
        {
          text: textArb,
          width: fc.integer({ min: 1, max: 80 }),
          align: fc.constantFrom('left', 'center', 'right'),
          valign: fc.constantFrom('top', 'middle', 'bottom'),
          font: fc.record(
            { size: fc.integer({ min: 4, max: 30 }), weight: fc.constantFrom('normal', 'bold') },
            { requiredKeys: [] },
          ),
          color: colorArb,
        },
        { requiredKeys: ['text'] },
      ),
    )
    .map(([common, layer]) => ({ ...common, ...layer })),
  fc
    .tuple(
      commonArb,
      fc.record(
        {
          image: fc.constantFrom('art/a.svg', '{{art}}', ' {{art}} ', 'art/{{name}}.png'),
          size: sizeArb,
          fit: fc.constantFrom('cover', 'contain', 'stretch'),
        },
        { requiredKeys: ['image'] },
      ),
    )
    .map(([common, layer]) => ({ ...common, ...layer })),
  fc
    .tuple(
      commonArb,
      fc.record(
        {
          shape: fc.constantFrom(
            'rect',
            'circle',
            'ellipse',
            'hex',
            'triangle',
            'meeple',
            'cube',
            'disc',
          ),
          size: sizeArb,
          r: fc.integer({ min: 1, max: 20 }),
          fill: colorArb,
          stroke: colorArb,
          strokeWidth: fc.integer({ min: 0, max: 3 }),
        },
        { requiredKeys: ['shape'] },
      ),
    )
    .map(([common, layer]) => ({ ...common, ...layer })),
);

const faceArb = fc.record(
  { fill: colorArb, stroke: colorArb, layers: fc.array(layerArb, { maxLength: 4 }) },
  { requiredKeys: [] },
);

/** An old type, without its id; the test numbers them. */
const typeArb = fc
  .record(
    {
      base: fc.constantFrom(...LEGACY_PRIMITIVES),
      name: fc.string({ maxLength: 12 }),
      size: sizeArb,
      shape: fc.constantFrom(
        'rect',
        'circle',
        'ellipse',
        'hex',
        'triangle',
        'meeple',
        'cube',
        'disc',
      ),
      corner: fc.integer({ min: 0, max: 6 }),
      fill: colorArb,
      front: faceArb,
      back: faceArb,
      rotationStep: fc.constantFrom(15, 45, 60, 90, 360),
      snap: fc.array(
        fc.record({
          id: fc.constantFrom('a', 'b', 'c'),
          points: fc.array(vecArb, { minLength: 1, maxLength: 3 }),
          accepts: fc.array(fc.constantFrom(...LEGACY_PRIMITIVES, 't0', 't1', 'nothing'), {
            maxLength: 3,
          }),
        }),
        { maxLength: 2 },
      ),
      range: fc.tuple(fc.integer({ min: -3, max: 3 }), fc.integer({ min: 4, max: 12 })),
      faces: fc.array(fc.oneof(fc.constantFrom('a', 'b', 'star'), fc.integer({ min: 0, max: 9 })), {
        minLength: 2,
        maxLength: 6,
      }),
    },
    { requiredKeys: ['base', 'size'] },
  )
  // Known gap: the old renderer fell back to the type's `fill` when the front's `fill`
  // was a template that came out empty. A face has one fill now, so that stays unchecked.
  .filter((type) => !(type.fill !== undefined && type.front?.fill?.includes('{{')));

const dataArb: fc.Arbitrary<Data> = fc.record(
  {
    colour: fc.constantFrom('red', 'ink', '#00f', ''),
    name: fc.constantFrom('Ann', '', '0', 'false', 'Bo Ek'),
    art: fc.constantFrom('art/a.png', '', 'art/b.svg'),
  },
  { requiredKeys: [] },
);

describe('upgrading old types', () => {
  it('keeps how every side looks, for any data', async () => {
    await fc.assert(
      fc.property(
        fc.array(typeArb, { minLength: 1, maxLength: 4 }),
        fc.array(dataArb, { minLength: 1, maxLength: 3 }),
        (drafts, data) => {
          const types = drafts.map((draft, i) =>
            LegacyComponentType.parse({ id: `t${i}`, ...draft }),
          );
          expectSameLook(types, PALETTE, () => [{}, ...data]);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('gives components the current format accepts', async () => {
    await fc.assert(
      fc.property(fc.array(typeArb, { minLength: 1, maxLength: 4 }), (drafts) => {
        const types = drafts.map((draft, i) =>
          LegacyComponentType.parse({ id: `t${i}`, ...draft }),
        );
        const assets = new AssetCollector();
        const bases = typesByBase(types);
        for (const type of types) {
          expect(() => ComponentType.parse(upgradeType(type, assets, bases))).not.toThrow();
        }
      }),
      { numRuns: 300 },
    );
  });
});
