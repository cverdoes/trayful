// The flow every export shares: a button, a dialog with its choices, drawing the pictures, and a ZIP to save.
import type { Assets } from '@trayful/formats/browser';
import { useState, type ReactNode } from 'react';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { DrawPictures, download, type Picture } from './DrawPictures';
import { zip, type ZipEntry } from './zip';

/** What one press of Export draws, and how its pictures become the archive's files. */
export interface ExportRun {
  pictures: readonly Picture[];
  bleed: number;
  files: (canvases: HTMLCanvasElement[]) => Promise<ZipEntry[]>;
}

/** Where an export has got to: drawing, packing, or stopped by a failure. */
function useExportRun(fileName: string, onSaved: () => void) {
  const [run, setRun] = useState<ExportRun>();
  const [packing, setPacking] = useState(false);
  const [failure, setFailure] = useState<string>();
  const reset = () => {
    setRun(undefined);
    setPacking(false);
    setFailure(undefined);
  };
  const begin = (next: ExportRun) => {
    setFailure(undefined);
    setRun(next);
  };
  const finish = async (exporting: ExportRun, canvases: HTMLCanvasElement[]) => {
    setPacking(true);
    try {
      download(fileName, zip(await exporting.files(canvases)));
      reset();
      onSaved();
    } catch (error) {
      // Most likely the browser ran out of memory for a large export.
      setRun(undefined);
      setPacking(false);
      setFailure(`${String(error)} Try again with fewer components, or a lower resolution.`);
    }
  };
  return { run, packing, failure, reset, begin, finish };
}

/** An export's button, and its dialog with what it holds, its progress and any failure. */
export function ExportDialog({
  label,
  title,
  fileName,
  disabled,
  assets,
  start,
  children,
}: Readonly<{
  label: string;
  title: string;
  fileName: string;
  disabled: boolean;
  assets: Assets;
  /** Fixes what to draw when Export is pressed, so the page changing meanwhile does not restart it. */
  start: () => ExportRun;
  /** What the export holds, and its choices. */
  children: ReactNode;
}>) {
  const [open, setOpen] = useState(false);
  const exporting = useExportRun(fileName, () => setOpen(false));
  const { run, packing, failure } = exporting;
  const close = () => {
    exporting.reset();
    setOpen(false);
  };
  return (
    <>
      <Button icon="download" disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </Button>
      {open && (
        <Dialog
          title={title}
          onClose={close}
          actions={
            <>
              <Button onClick={close}>Cancel</Button>
              <Button
                variant="primary"
                disabled={run !== undefined}
                onClick={() => exporting.begin(start())}
              >
                Export
              </Button>
            </>
          }
        >
          {children}
          {run && !packing && (
            <DrawPictures
              pictures={run.pictures}
              bleed={run.bleed}
              assets={assets}
              onDone={(canvases) => void exporting.finish(run, canvases)}
            />
          )}
          {failure && (
            <p className="error" role="alert">
              {failure}
            </p>
          )}
          {packing && (
            <p className="muted" role="status">
              Packing the ZIP file…
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}
