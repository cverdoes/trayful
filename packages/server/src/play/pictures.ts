import { randomUUID } from 'node:crypto';
import type { ServerMessage } from '@trayful/core';

/** A snapshot could not be taken, usually because no browser has the table open. */
export class SnapshotError extends Error {}

interface Waiting {
  resolve: (png: Buffer) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
  /** Browsers that may still answer; one that cannot draw it leaves the others to try. */
  pending: number;
}

/**
 * Pictures an agent asked a watching browser to draw, waiting for the first browser
 * to send one. A browser that cannot draw it, such as one not showing the surface
 * asked for, says why; the request fails only when every browser has said so. The
 * table session sends the requests and passes the answers back here.
 *
 * Only the host's own browsers draw: only they are shown what the agent asks to see,
 * and the session passes on only their answers, so a guest can neither watch over the
 * agent's shoulder nor hand it a picture of their making.
 */
export class PictureRequests {
  private waiting = new Map<string, Waiting>();

  /** `drawers`: the browsers that may draw, as the session's listeners. */
  constructor(private readonly drawers: () => ((message: ServerMessage) => void)[]) {}

  /** Sends a request to every browser that may draw, and resolves with the first PNG back. */
  request(message: (id: string) => ServerMessage, timeoutMs: number): Promise<Buffer> {
    const drawers = this.drawers();
    if (drawers.length === 0) {
      return Promise.reject(
        new SnapshotError(
          "No browser has the table open as the host, so there is nothing to draw the picture with. Open the table in the host's browser first.",
        ),
      );
    }
    const id = randomUUID();
    return new Promise<Buffer>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new SnapshotError('The browser did not send the picture in time.'));
      }, timeoutMs);
      this.waiting.set(id, { resolve, reject, timer, pending: drawers.length });
      for (const drawer of drawers) drawer(message(id));
    });
  }

  /** A browser's answer: the picture as base64, or why it could not draw it. */
  answer(id: string, png?: string, error?: string): void {
    const waiting = this.waiting.get(id);
    if (!waiting) return; // Another browser answered first, or it timed out.
    waiting.pending -= 1;
    if (!png && waiting.pending > 0) return;
    this.waiting.delete(id);
    clearTimeout(waiting.timer);
    if (png) waiting.resolve(Buffer.from(png, 'base64'));
    else waiting.reject(new SnapshotError(error ?? 'The browser could not draw the table.'));
  }

  /** Gives up on every picture still awaited. */
  cancelAll(reason: string): void {
    for (const [id, waiting] of [...this.waiting]) {
      waiting.pending = 1;
      this.answer(id, undefined, reason);
    }
  }
}
