// Export images: a picture of each chosen design, drawn one after the other, downloaded as a ZIP.
import type { Assets } from '@trayful/formats/browser';
import type Konva from 'konva';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { sizeOf } from '../render/geometry';
import { imagesSettled } from '../render/images';
import { Select } from '../design/panel/controls';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { ComponentPicture } from './ComponentPicture';
import { archiveFiles, type ImageJob } from './exportImages';
import { DPIS, type Dpi, type PrintOptions } from './options';
import { zip } from './zip';

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** The PNG of the picture on a stage once it is drawn, at `dpi` dots per inch. */
async function pictureOf(
  stage: RefObject<Konva.Stage | null>,
  dpi: Dpi,
): Promise<Uint8Array | undefined> {
  // Let the picture mount, its images load, and Konva draw them.
  await frame();
  await imagesSettled();
  await frame();
  await frame();
  const blob = await stage.current?.toBlob({ pixelRatio: dpi / 96 });
  return blob instanceof Blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
}

/** Hands the browser a file to save, as if a link to it had been followed. */
function download(name: string, data: Uint8Array<ArrayBuffer>): void {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const DPI_LABELS: Record<Dpi, string> = {
  150: '150 dpi, for the screen',
  300: '300 dpi, for printing',
  600: '600 dpi, for print shops',
};

/** The Export images button, and the dialog that draws and downloads the pictures. */
export function ExportImages({
  project,
  jobs,
  options,
  assets,
  onDpi,
}: Readonly<{
  project: string;
  jobs: readonly ImageJob[];
  options: PrintOptions;
  assets: Assets;
  onDpi: (dpi: Dpi) => void;
}>) {
  const [open, setOpen] = useState(false);
  // What is being drawn, fixed when Export is pressed, so the page changing meanwhile does not restart it.
  const [run, setRun] = useState<{ jobs: readonly ImageJob[]; dpi: Dpi }>();
  const close = () => {
    setRun(undefined);
    setOpen(false);
  };
  const finish = (drawn: { job: ImageJob; data: Uint8Array }[]) => {
    download(`${project}-images.zip`, zip(archiveFiles(drawn)));
    close();
  };
  const bleed = options.bleed ? ` with ${options.bleed} mm bleed` : '';
  return (
    <>
      <Button icon="download" disabled={jobs.length === 0} onClick={() => setOpen(true)}>
        Export images…
      </Button>
      {open && (
        <Dialog
          title="Export images"
          onClose={close}
          actions={
            <>
              <Button onClick={close}>Cancel</Button>
              <Button
                variant="primary"
                disabled={run !== undefined}
                onClick={() => setRun({ jobs, dpi: options.dpi })}
              >
                Export
              </Button>
            </>
          }
        >
          <p>
            One PNG for each side of each chosen design{bleed}, {jobs.length}{' '}
            {jobs.length === 1 ? 'picture' : 'pictures'} in a ZIP file.
          </p>
          <Field label="Resolution">
            <Select
              value={String(options.dpi)}
              options={DPIS.map(String)}
              labels={Object.fromEntries(DPIS.map((dpi) => [String(dpi), DPI_LABELS[dpi]]))}
              onChange={(dpi) => dpi && onDpi(Number(dpi) as Dpi)}
            />
          </Field>
          {run && (
            <Drawing
              jobs={run.jobs}
              dpi={run.dpi}
              bleed={options.bleed}
              assets={assets}
              onDone={finish}
            />
          )}
        </Dialog>
      )}
    </>
  );
}

/** Draws the pictures one at a time off screen, showing how far it has come. */
function Drawing({
  jobs,
  dpi,
  bleed,
  assets,
  onDone,
}: Readonly<{
  jobs: readonly ImageJob[];
  dpi: Dpi;
  bleed: number;
  assets: Assets;
  onDone: (drawn: { job: ImageJob; data: Uint8Array }[]) => void;
}>) {
  const [index, setIndex] = useState(0);
  const drawn = useRef<{ job: ImageJob; data: Uint8Array }[]>([]);
  const stage = useRef<Konva.Stage>(null);
  // Kept aside, so a new callback from the page redrawing does not start a picture over.
  const done = useRef(onDone);
  done.current = onDone;
  const job = jobs[index];

  useEffect(() => {
    if (!job) return;
    const cancelled = { current: false };
    void pictureOf(stage, dpi).then((data) => {
      if (cancelled.current || !data) return;
      drawn.current.push({ job, data });
      if (index + 1 < jobs.length) setIndex(index + 1);
      else done.current(drawn.current);
    });
    return () => {
      cancelled.current = true;
    };
  }, [job, index, jobs.length, dpi]);

  if (!job) return null;
  return (
    <>
      <progress className="print-progress" max={jobs.length} value={index} />
      <p className="muted" role="status">
        Drawing {index + 1} of {jobs.length}: {job.name}
      </p>
      <div className="print-offscreen" aria-hidden>
        <ComponentPicture
          key={job.name}
          spec={job.spec}
          type={job.type}
          face={job.face}
          size={sizeOf(job.type)}
          bleed={bleed}
          assets={assets}
          stage={stage}
        />
      </div>
    </>
  );
}
