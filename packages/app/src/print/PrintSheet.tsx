// One side of a sheet of paper, with its components drawn at real size.
import type { Assets } from '@trayful/formats/browser';
import { Group, Layer, Stage } from 'react-konva';
import { Component } from '../render/Component';
import { previewPiece } from '../render/Preview';
import type { PaperSize } from './paper';
import type { PrintPage } from './sheets';

/** CSS pixels per millimetre: browsers print 96 px to the inch. */
const PX = 96 / 25.4;

export function PrintSheet({
  page,
  size,
  assets,
}: Readonly<{ page: PrintPage; size: PaperSize; assets: Assets }>) {
  return (
    <section
      className="sheet"
      data-face={page.face}
      style={{ width: `${size[0]}mm`, height: `${size[1]}mm` }}
    >
      {page.items.map(({ item: { spec, type }, x, y, w, h, scale }) => (
        <div
          key={spec.id}
          className="sheet-item"
          title={spec.id}
          style={{ left: `${x}mm`, top: `${y}mm`, width: `${w}mm`, height: `${h}mm` }}
        >
          <Stage width={w * PX} height={h * PX} listening={false}>
            <Layer>
              <Group x={(w * PX) / 2} y={(h * PX) / 2} scaleX={PX * scale} scaleY={PX * scale}>
                <Component
                  piece={previewPiece(type, spec.data, page.face)}
                  type={type}
                  assets={assets}
                />
              </Group>
            </Layer>
          </Stage>
        </div>
      ))}
    </section>
  );
}
