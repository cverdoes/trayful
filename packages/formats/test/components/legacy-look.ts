// How the first format's renderer drew an old type, to check that the upgrade does not
// change how anything looks: `expectSameLook` compares it with drawingOf on the
// upgraded component.
import { expect } from 'vitest';
import { assetsOf } from '../../src/components/component.js';
import {
  drawingOf,
  isShown,
  resolveColor,
  type Drawing,
  type Shown,
} from '../../src/components/drawing.js';
import { renderTemplate } from '../../src/components/fields.js';
import {
  drawnShape,
  type Layer,
  type LegacyComponentType,
  takesRadius,
  type Scalar,
} from '../../src/schemas/index.js';
import { AssetCollector, typesByBase, upgradeType } from '../../src/loading/upgrade.js';

export type Data = Record<string, Scalar | undefined>;
type OldDrawing = Pick<Drawing, 'outline' | 'corner' | 'fill' | 'stroke' | 'plainBack'> & {
  layers: unknown[];
};

const TWO_SIDED = new Set(['card', 'tile', 'token']);

/** How the first format's renderer drew one side of a type. */
function oldDrawing(
  type: LegacyComponentType,
  down: boolean,
  data: Data,
  palette: Record<string, string>,
): OldDrawing {
  const back = TWO_SIDED.has(type.base) && down;
  const face = back ? type.back : type.front;
  const color = (value: string | undefined) => resolveColor(value, data, palette);
  return {
    outline: drawnShape(type.shape ?? (type.base === 'meeple' ? 'meeple' : 'rect')),
    corner: type.corner ?? (type.base === 'die' ? 2 : 0),
    fill: oldFill(type, back, color),
    stroke: color(face?.stroke) ?? '#5c5346',
    plainBack: back && !type.back,
    layers: (face?.layers ?? []).flatMap((layer) => oldLayer(layer, data, color)),
  };
}

function oldFill(
  type: LegacyComponentType,
  back: boolean,
  color: (value: string | undefined) => string | undefined,
): string {
  const face = back ? type.back : type.front;
  const own = color(face?.fill);
  if (own !== undefined) return own;
  if (back && !type.back) return '#3b4252';
  const typeFill = back ? undefined : color(type.fill);
  if (typeFill !== undefined) return typeFill;
  if (type.base === 'zone') return 'transparent';
  return back ? '#3b4252' : '#f4f1ea';
}

/** One old layer, in the terms of a drawing layer, or nothing when it was not drawn. */
function oldLayer(
  layer: Layer,
  data: Data,
  color: (value: string | undefined) => string | undefined,
): unknown[] {
  if (!isShown(layer.when, data)) return [];
  const common = { at: layer.at ?? [0, 0], rotate: layer.rotate ?? 0, opacity: layer.opacity ?? 1 };
  if ('text' in layer) {
    const text = renderTemplate(layer.text, data);
    if (!text) return [];
    const { width, font } = layer;
    const align = layer.align ?? 'left';
    const valign = layer.valign ?? 'top';
    return [
      {
        kind: 'text',
        ...common,
        text,
        width,
        align,
        valign,
        font,
        color: color(layer.color) ?? '#111',
      },
    ];
  }
  if ('image' in layer) {
    const file = renderTemplate(layer.image, data).trim();
    return file
      ? [{ kind: 'image', ...common, file, size: layer.size, fit: layer.fit ?? 'cover' }]
      : [];
  }
  const stroke = color(layer.stroke);
  const { shape, size, r, strokeWidth } = layer;
  return [
    {
      kind: 'shape',
      ...common,
      shape: drawnShape(shape),
      size,
      // Shapes that fill their box ignored `r`.
      r: takesRadius(shape) ? r : undefined,
      fill: color(layer.fill),
      stroke,
      strokeWidth: strokeWidth ?? (stroke ? 0.3 : 0),
    },
  ];
}

/** Leaves out keys that hold nothing, as both drawings do in different places. */
const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

function newDrawing(...args: Parameters<typeof drawingOf>): OldDrawing {
  const { outline, corner, fill, stroke, plainBack, layers } = drawingOf(...args);
  return { outline, corner, fill, stroke, plainBack, layers };
}

/** Upgrades old types and checks each side looks the same for each set of data. */
export function expectSameLook(
  types: LegacyComponentType[],
  palette: Record<string, string>,
  dataOf: (id: string) => Data[],
) {
  const collector = new AssetCollector();
  collector.palette(palette);
  const bases = typesByBase(types);
  const upgraded = types.map((type) => upgradeType(type, collector, bases));
  const assets = assetsOf(collector.file());
  for (const [i, type] of types.entries()) {
    for (const data of dataOf(type.id)) {
      for (const face of ['up', 'down'] as const) {
        const shown: Shown = { face, data };
        expect(plain(newDrawing(upgraded[i]!, shown, assets)), `${type.id} ${face}`).toEqual(
          plain(oldDrawing(type, face === 'down', data, palette)),
        );
      }
    }
  }
}
