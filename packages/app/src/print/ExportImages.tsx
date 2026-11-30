// Export images: a picture of each chosen design, downloaded as a ZIP.
import type { Assets } from '@trayful/formats/browser';
import { Select } from '../design/panel/controls';
import { Field } from '../ui/Field';
import { pngOf } from './DrawPictures';
import { ExportDialog, type ExportRun } from './ExportDialog';
import { archiveFiles, type ImageJob } from './exportImages';
import { DPIS, type Dpi, type PrintOptions } from './options';

const DPI_LABELS: Record<Dpi, string> = {
  150: '150 dpi, for the screen',
  300: '300 dpi, for printing',
  600: '600 dpi, for print shops',
};

/** Drawing each job's picture, at `dpi` with `bleed` millimetres around it, into the archive's files. */
export function imagesRun(jobs: readonly ImageJob[], dpi: Dpi, bleed: number): ExportRun {
  const pixelRatio = dpi / 96;
  return {
    pictures: jobs.map((job) => ({ ...job, label: job.name, pixelRatio })),
    bleed,
    files: async (canvases) => {
      const drawn = await Promise.all(
        jobs.map(async (job, i) => ({ job, data: await pngOf(canvases[i]!) })),
      );
      return archiveFiles(drawn);
    },
  };
}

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
  const bleed = options.bleed ? ` with ${options.bleed} mm bleed` : '';
  const start = () => imagesRun(jobs, options.dpi, options.bleed);
  return (
    <ExportDialog
      label="Export images…"
      title="Export images"
      fileName={`${project}-images.zip`}
      disabled={jobs.length === 0}
      assets={assets}
      start={start}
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
    </ExportDialog>
  );
}
