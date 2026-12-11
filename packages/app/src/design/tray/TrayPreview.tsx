// The design being edited in the Tray, drawn beside the grids, so a change to its
// text or picture shows at once without going back to the component.
import { sidesOf, type ComponentType } from '@trayful/formats/browser';
import { previewPiece } from '../../render/Preview';
import { Thumbnail } from '../../render/Thumbnail';
import type { Values } from './tray';

/** How long the longer side of each picture is, in pixels. */
const LENGTH = 180;

/** Both sides of one design, with which row of which entry it is. */
export function TrayPreview({
  type,
  data,
  caption,
}: Readonly<{ type: ComponentType; data: Values; caption: string }>) {
  const piece = previewPiece(type, data, 'up');
  const sides = sidesOf(type) === 2 ? (['up', 'down'] as const) : (['up'] as const);
  return (
    <aside className="tray-preview" aria-label="Variant being edited">
      <p className="tray-preview-caption">{caption}</p>
      <div className="tray-preview-sides">
        {sides.map((face) => (
          <Thumbnail key={face} piece={piece} face={face} length={LENGTH} />
        ))}
      </div>
    </aside>
  );
}
