// An export an agent asked for: drawn off screen by the host's browser and uploaded to the server.
import type { ExportRequest } from '@trayful/core';
import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { DrawPictures } from './DrawPictures';
import { decksOf, deckSheets } from './deckSheets';
import type { ExportRun } from './ExportDialog';
import { imagesRun } from './ExportImages';
import { imageJobs } from './exportImages';
import { sheetsRun } from './ExportSheets';
import { designsOf, type Spec } from './selection';
import { zip } from './zip';

/** What an agent's request draws, the same way the print page's buttons do. */
async function runFor(project: string, request: ExportRequest): Promise<ExportRun> {
  const types = useStore.getState().view!.types;
  const response = await fetch(`/api/components?project=${encodeURIComponent(project)}`);
  if (!response.ok) throw new Error('This browser could not read the components.');
  const designs = designsOf((await response.json()) as Spec[]);
  if (request.kind === 'sheets') {
    return sheetsRun(project, deckSheets(decksOf(designs, types, request.only)));
  }
  const jobs = imageJobs(designs, types, request.only, request.sides ?? 'both');
  return imagesRun(jobs, request.dpi ?? 300, request.bleed ?? 0);
}

/** Uploads an export's ZIP file to the server, which saves it for the agent. */
async function upload(id: string, run: ExportRun, canvases: HTMLCanvasElement[]): Promise<void> {
  const { project, table } = useStore.getState().view!;
  const params = new URLSearchParams({ project, table, id });
  const response = await fetch(`/api/exports?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip' },
    body: zip(await run.files(canvases)),
  });
  if (!response.ok) throw new Error(`The server did not take the export (${response.status}).`);
}

/** Ends an agent's export, telling the server why when it failed. */
function endJob(id: string, err?: unknown): void {
  if (err !== undefined) {
    const error = err instanceof Error ? err.message : 'The browser could not draw the export.';
    useStore.getState().send({ type: 'snapshot', id, error });
  }
  useStore.setState({ exportJob: undefined });
}

/**
 * Draws the export an agent asked for, out of sight, and uploads it. Only the host's
 * browser exports; any other browser says so at once, and the agent waits for the host's.
 */
export function ExportJob() {
  const job = useStore((s) => s.exportJob);
  const assets = useStore((s) => s.view?.assets);
  const [run, setRun] = useState<ExportRun>();

  useEffect(() => {
    setRun(undefined);
    if (!job) return;
    const { send, me, view } = useStore.getState();
    if (!me?.host || !view) {
      endJob(job.id, new Error("Only a browser on the host's computer can export."));
      return;
    }
    send({ type: 'export-started', id: job.id });
    runFor(view.project, job.export).then(setRun, (err: unknown) => endJob(job.id, err));
  }, [job]);

  if (!job || !run || !assets) return null;
  const finish = (canvases: HTMLCanvasElement[]) =>
    void upload(job.id, run, canvases).then(
      () => endJob(job.id),
      (err: unknown) => endJob(job.id, err),
    );
  return (
    <div className="print-offscreen" aria-hidden>
      <DrawPictures
        key={job.id}
        pictures={run.pictures}
        bleed={run.bleed}
        assets={assets}
        onDone={finish}
      />
    </div>
  );
}
