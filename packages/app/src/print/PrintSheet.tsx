// One side of a sheet of paper, with its components drawn at real size and its cut guides.
import type { Assets } from '@trayful/formats/browser';
import { Group, Layer, Stage } from 'react-konva';
import { Component } from '../render/Component';
import { previewPiece } from '../render/Preview';
import { WithBleed } from './Bleed';
import type { Placed } from './layout';
import type { Line } from './marks';
import type { Guides } from './options';
import type { PaperSize } from './paper';
import type { PrintItem, PrintPage } from './sheets';

/** CSS pixels per millimetre: browsers print 96 px to the inch. */
const PX = 96 / 25.4;

export function PrintSheet({
  page,
  size,
  bleed,
  guides,
  assets,
}: Readonly<{ page: PrintPage; size: PaperSize; bleed: number; guides: Guides; assets: Assets }>) {
  return (
    <section
      className="sheet"
      data-face={page.face}
      style={{ width: `${size[0]}mm`, height: `${size[1]}mm` }}
    >
      {page.items.map((placed) => (
        <PrintedComponent
          key={placed.item.spec.id}
          placed={placed}
          face={page.face}
          bleed={bleed}
          outlined={guides === 'outline'}
          assets={assets}
        />
      ))}
      {page.marks.length > 0 && <CropMarks marks={page.marks} size={size} />}
    </section>
  );
}

/** A component at its place on the sheet, its bleed around it. */
function PrintedComponent({
  placed: { item, x, y, w, h, scale },
  face,
  bleed,
  outlined,
  assets,
}: Readonly<{
  placed: Placed<PrintItem>;
  face: 'up' | 'down';
  bleed: number;
  outlined: boolean;
  assets: Assets;
}>) {
  const [width, height] = [w + 2 * bleed, h + 2 * bleed];
  // Lying flat, as on paper: no shadow.
  const piece = { ...previewPiece(item.type, item.spec.data, face), locked: true };
  return (
    <div
      className={outlined ? 'sheet-item sheet-item-outlined' : 'sheet-item'}
      title={item.spec.id}
      style={{
        left: `${x - bleed}mm`,
        top: `${y - bleed}mm`,
        width: `${width}mm`,
        height: `${height}mm`,
      }}
    >
      <Stage width={width * PX} height={height * PX} listening={false}>
        <Layer>
          <Group x={(width * PX) / 2} y={(height * PX) / 2} scaleX={PX * scale} scaleY={PX * scale}>
            {bleed > 0 ? (
              <WithBleed piece={piece} type={item.type} assets={assets} bleed={bleed / scale} />
            ) : (
              <Component piece={piece} type={item.type} assets={assets} />
            )}
          </Group>
        </Layer>
      </Stage>
    </div>
  );
}

function CropMarks({ marks, size }: Readonly<{ marks: readonly Line[]; size: PaperSize }>) {
  return (
    <svg className="sheet-marks" viewBox={`0 0 ${size[0]} ${size[1]}`} aria-hidden>
      {marks.map((line) => (
        <line key={`${line.x1},${line.y1},${line.x2},${line.y2}`} {...line} />
      ))}
    </svg>
  );
}
