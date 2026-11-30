import { randomUUID } from 'node:crypto';
import type { ClientMessage, ExportRequest, ServerMessage } from '@trayful/core';

/** How long the host's browser has to say it is drawing an export, and then to finish it. */
const EXPORT_START_MS = 15_000;
const EXPORT_DRAW_MS = 10 * 60_000;

/** A snapshot could not be taken, usually because no browser has the table open. */
export class SnapshotError extends Error {}

interface Waiting {
  resolve: (data: Buffer) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
  /** Browsers that may still answer; one that cannot draw it leaves the others to try. */
  pending: number;
  /** Only an upload answers it (see `deliver`), never a picture over the socket. */
  upload: boolean;
}

/**
 * Pictures an agent asked a watching browser to draw, waiting for the first browser
 * to send one. A browser that cannot draw it, such as one not showing the surface
 * asked for, says why; the request fails only when every browser has said so. The
 * table session sends the requests and passes the answers back here.
 */
export class PictureRequests {
  private waiting = new Map<string, Waiting>();

  constructor(
    private readonly broadcast: (message: ServerMessage) => void,
    private readonly watchers: () => number,
  ) {}

  /**
   * Sends a request to every watching browser, and resolves with the first picture or
   * file back. `late` says what went wrong when none comes in time.
   */
  request(
    message: (id: string) => ServerMessage,
    timeoutMs: number,
    { late = 'The browser did not send the picture in time.', upload = false } = {},
  ): Promise<Buffer> {
    const watchers = this.watchers();
    if (watchers === 0) {
      return Promise.reject(
        new SnapshotError(
          'No browser has the table open, so there is nothing to draw the picture with. Open the table in a browser first.',
        ),
      );
    }
    const id = randomUUID();
    return new Promise<Buffer>((resolve, reject) => {
      const timer = this.timeout(id, timeoutMs, late);
      this.waiting.set(id, { resolve, reject, timer, pending: watchers, upload });
      this.broadcast(message(id));
    });
  }

  /** A browser's message about a request: its answer, or that it has started on an export. */
  hear(message: Extract<ClientMessage, { type: 'snapshot' | 'export-started' }>): void {
    if (message.type === 'export-started') this.started(message.id);
    else this.answer(message.id, message.png, message.error);
  }

  /** A browser's answer: the picture as base64, or why it could not draw it. */
  answer(id: string, png?: string, error?: string): void {
    const waiting = this.waiting.get(id);
    if (!waiting) return; // Another browser answered first, or it timed out.
    waiting.pending -= 1;
    // An export is uploaded by the host's browser; any browser can send a picture.
    if (png && !waiting.upload) this.deliver(id, Buffer.from(png, 'base64'));
    else if (waiting.pending === 0) {
      this.settle(id)?.reject(new SnapshotError(error ?? 'The browser could not draw the table.'));
    }
  }

  /** A file a browser sent for a request some other way, such as an upload. False when nobody awaits it. */
  deliver(id: string, data: Buffer): boolean {
    const waiting = this.settle(id);
    waiting?.resolve(data);
    return waiting !== undefined;
  }

  /**
   * Asks the host's browser to draw an export and upload it as a ZIP file (see
   * `deliver`). Other browsers say they cannot. The host's browser says it has
   * started within seconds, and then has minutes to finish.
   */
  requestExport(request: ExportRequest): Promise<Buffer> {
    return this.request(
      (id) => ({ type: 'export-request', id, export: request }),
      EXPORT_START_MS,
      {
        late: "No browser on the host's computer took the export. Open the table there in a browser first.",
        upload: true,
      },
    );
  }

  /** The host's browser has started drawing an export: it gets minutes, from now. */
  private started(id: string): void {
    const waiting = this.waiting.get(id);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    waiting.timer = this.timeout(
      id,
      EXPORT_DRAW_MS,
      'The browser did not finish the export in time. Try fewer components or a lower resolution.',
    );
  }

  private timeout(id: string, timeoutMs: number, late: string): NodeJS.Timeout {
    return setTimeout(() => this.settle(id)?.reject(new SnapshotError(late)), timeoutMs);
  }

  /** Stops waiting for a request, and returns who was waiting. */
  private settle(id: string): Waiting | undefined {
    const waiting = this.waiting.get(id);
    if (!waiting) return undefined;
    this.waiting.delete(id);
    clearTimeout(waiting.timer);
    return waiting;
  }

  /** Gives up on every picture still awaited. */
  cancelAll(reason: string): void {
    for (const [id, waiting] of [...this.waiting]) {
      waiting.pending = 1;
      this.answer(id, undefined, reason);
    }
  }
}
