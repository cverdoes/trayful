// Draws components one at a time off screen, for the exports, showing how far it has come.
import type { Assets, ComponentType } from '@trayful/formats/browser';
import type Konva from 'konva';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { sizeOf } from '../render/geometry';
import { imagesSettled } from '../render/images';
import { ComponentPicture } from './ComponentPicture';
import type { Spec } from './selection';

/** One side of one component to draw. */
export interface Picture {
  /** What the progress line calls it. */
  label: string;
  spec: Spec;
  type: ComponentType;
  face: 'up' | 'down';
  /** Canvas pixels for each CSS pixel of the component at real size (96 to the inch). */
  pixelRatio: number;
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** The picture on a stage once it is drawn. */
async function canvasOf(
  stage: RefObject<Konva.Stage | null>,
  pixelRatio: number,
): Promise<HTMLCanvasElement | undefined> {
  // Let the picture mount, its images load, and Konva draw them.
  await frame();
  await imagesSettled();
  await frame();
  await frame();
  return stage.current?.toCanvas({ pixelRatio });
}

/** Draws `pictures` in turn and hands over their canvases, in the same order. */
export function DrawPictures({
  pictures,
  bleed,
  assets,
  onDone,
}: Readonly<{
  pictures: readonly Picture[];
  bleed: number;
  assets: Assets;
  onDone: (canvases: HTMLCanvasElement[]) => void;
}>) {
  const [index, setIndex] = useState(0);
  const drawn = useRef<HTMLCanvasElement[]>([]);
  const stage = useRef<Konva.Stage>(null);
  // Kept aside, so a new callback from the page redrawing does not start a picture over.
  const done = useRef(onDone);
  done.current = onDone;
  const picture = pictures[index];

  useEffect(() => {
    if (!picture) return;
    const cancelled = { current: false };
    void canvasOf(stage, picture.pixelRatio).then((canvas) => {
      if (cancelled.current || !canvas) return;
      drawn.current.push(canvas);
      if (index + 1 < pictures.length) setIndex(index + 1);
      else done.current(drawn.current);
    });
    return () => {
      cancelled.current = true;
    };
  }, [picture, index, pictures.length]);

  if (!picture) return null;
  return (
    <>
      <progress className="print-progress" max={pictures.length} value={index} />
      <p className="muted" role="status">
        Drawing {index + 1} of {pictures.length}: {picture.label}
      </p>
      <div className="print-offscreen" aria-hidden>
        <ComponentPicture
          key={index}
          spec={picture.spec}
          type={picture.type}
          face={picture.face}
          size={sizeOf(picture.type)}
          bleed={bleed}
          assets={assets}
          stage={stage}
        />
      </div>
    </>
  );
}

/** A canvas as PNG file bytes. */
export async function pngOf(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The browser could not make a PNG of a picture.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Hands the browser a ZIP file to save, as if a link to it had been followed. */
export function download(name: string, data: Uint8Array<ArrayBuffer>): void {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
