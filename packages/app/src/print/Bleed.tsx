// A component drawn with bleed: its picture carried on past its edges, to be cut off.
import type { Piece } from '@trayful/core';
import type { Assets, ComponentType } from '@trayful/formats/browser';
import { Group } from 'react-konva';
import { Component } from '../render/Component';
import { sizeOf } from '../render/geometry';

/** Left, middle and right (or top, middle and bottom) of the face and its bleed. */
const SIDES = [-1, 0, 1] as const;
type Side = (typeof SIDES)[number];

/** Where a strip of the bleed, or the face itself, starts and how long it is, along one axis. */
function strip(side: Side, size: number, bleed: number): [start: number, length: number] {
  if (side === 0) return [-size / 2, size];
  return side < 0 ? [-size / 2 - bleed, bleed] : [size / 2, bleed];
}

/** The type with square corners, so the bleed fills them; the corners are rounded when cutting. */
function squareCorners(type: ComponentType): ComponentType {
  return type.face?.corner ? { ...type, face: { ...type.face, corner: 0 } } : type;
}

/**
 * Draws a component centred on (0, 0), in millimetres, with `bleed` millimetres more
 * picture all round. A rectangle's bleed mirrors the edge of its face, as print-and-play
 * makers do by hand, so colours, pictures and patterns run on as they were. Other
 * shapes would show seams when mirrored, so they get a larger copy of themselves behind.
 */
export function WithBleed({
  piece,
  type,
  assets,
  bleed,
}: Readonly<{ piece: Piece; type: ComponentType; assets: Assets; bleed: number }>) {
  const [w, h] = sizeOf(type);
  if ((type.face?.shape ?? 'rect') !== 'rect') {
    return (
      <>
        <Group scaleX={(w + 2 * bleed) / w} scaleY={(h + 2 * bleed) / h}>
          <Component piece={piece} type={type} assets={assets} />
        </Group>
        <Component piece={piece} type={type} assets={assets} />
      </>
    );
  }
  const square = squareCorners(type);
  return (
    <>
      {SIDES.flatMap((sx) =>
        SIDES.map((sy) => {
          const [clipX, clipWidth] = strip(sx, w, bleed);
          const [clipY, clipHeight] = strip(sy, h, bleed);
          return (
            <Group
              key={`${sx},${sy}`}
              clipX={clipX}
              clipY={clipY}
              clipWidth={clipWidth}
              clipHeight={clipHeight}
            >
              {/* Mirrored across the edge it touches: x becomes 2 × edge − x. */}
              <Group x={sx * w} y={sy * h} scaleX={sx === 0 ? 1 : -1} scaleY={sy === 0 ? 1 : -1}>
                <Component piece={piece} type={square} assets={assets} />
              </Group>
            </Group>
          );
        }),
      )}
    </>
  );
}
