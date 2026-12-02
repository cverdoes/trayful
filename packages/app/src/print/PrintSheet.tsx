// One side of a sheet of paper, with its components drawn at real size and its cut guides.
import type { Assets } from '@trayful/formats/browser';
import { ComponentPicture } from './ComponentPicture';
import type { Placed } from './layout';
import type { Line } from './marks';
import type { Guides } from './options';
import type { PaperSize } from './paper';
import type { PrintItem, PrintPage } from './sheets';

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
      <ComponentPicture
        spec={item.spec}
        type={item.type}
        face={face}
        size={[w, h]}
        scale={scale}
        bleed={bleed}
        assets={assets}
      />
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
