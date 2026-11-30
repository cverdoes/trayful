// A component drawn as it is printed: flat, at its size on paper, with its bleed around it.
import type { Assets, ComponentType } from '@trayful/formats/browser';
import type Konva from 'konva';
import type { Ref } from 'react';
import { Group, Layer, Stage } from 'react-konva';
import { Component } from '../render/Component';
import { previewPiece } from '../render/Preview';
import { WithBleed } from './Bleed';
import type { Spec } from './selection';

/** CSS pixels per millimetre: browsers print 96 px to the inch. */
export const PX = 96 / 25.4;

/** A component's picture on its own canvas, `bleed` millimetres larger than the component on every side. */
export function ComponentPicture({
  spec,
  type,
  face,
  size: [w, h],
  scale = 1,
  bleed,
  assets,
  stage,
}: Readonly<{
  spec: Spec;
  type: ComponentType;
  face: 'up' | 'down';
  /** Width and height on paper in millimetres, after `scale`. */
  size: [number, number];
  scale?: number;
  bleed: number;
  assets: Assets;
  stage?: Ref<Konva.Stage>;
}>) {
  const [width, height] = [w + 2 * bleed, h + 2 * bleed];
  // Lying flat, as on paper: no shadow.
  const piece = { ...previewPiece(type, spec.data, face), locked: true };
  return (
    <Stage ref={stage} width={width * PX} height={height * PX} listening={false}>
      <Layer>
        <Group x={(width * PX) / 2} y={(height * PX) / 2} scaleX={PX * scale} scaleY={PX * scale}>
          {bleed > 0 ? (
            <WithBleed piece={piece} type={type} assets={assets} bleed={bleed / scale} />
          ) : (
            <Component piece={piece} type={type} assets={assets} />
          )}
        </Group>
      </Layer>
    </Stage>
  );
}
