import type { ServerMessage } from '@trayful/core';
import { describe, expect, it, vi } from 'vitest';
import { PictureRequests, SnapshotError } from '../../src/play/pictures.js';

/** Picture requests to `watchers` browsers, with the requests sent kept in `sent`. */
function requests(watchers: number) {
  const sent: ServerMessage[] = [];
  return {
    sent,
    pictures: new PictureRequests(
      (m) => sent.push(m),
      () => watchers,
    ),
  };
}

const idOf = (message: ServerMessage | undefined) => (message as { id: string }).id;

describe('PictureRequests', () => {
  it('fails at once when no browser is watching', async () => {
    const { pictures } = requests(0);
    await expect(
      pictures.request((id) => ({ type: 'snapshot-request', id }), 1000),
    ).rejects.toThrow(SnapshotError);
  });

  it('takes the first picture any browser sends', async () => {
    const { sent, pictures } = requests(2);
    const picture = pictures.request((id) => ({ type: 'snapshot-request', id }), 1000);
    pictures.answer(idOf(sent[0]), Buffer.from('png').toString('base64'));
    pictures.answer(idOf(sent[0]), Buffer.from('late').toString('base64'));
    expect((await picture).toString()).toBe('png');
  });

  it('waits for another browser when one cannot draw it', async () => {
    const { sent, pictures } = requests(2);
    const picture = pictures.request(
      (id) => ({ type: 'snapshot-request', id, surface: 'red' }),
      1000,
    );
    pictures.answer(idOf(sent[0]), undefined, 'This browser does not show "red".');
    pictures.answer(idOf(sent[0]), Buffer.from('red').toString('base64'));
    expect((await picture).toString()).toBe('red');
  });

  it('fails with the reason once every browser has said it cannot', async () => {
    const { sent, pictures } = requests(2);
    const picture = pictures.request((id) => ({ type: 'snapshot-request', id }), 1000);
    pictures.answer(idOf(sent[0]), undefined, 'Not here.');
    pictures.answer(idOf(sent[0]), undefined, 'Not here either.');
    await expect(picture).rejects.toThrow('Not here either.');
  });

  it('gives up on everything still awaited', async () => {
    const { pictures } = requests(3);
    const picture = pictures.request((id) => ({ type: 'snapshot-request', id }), 1000);
    pictures.cancelAll('The table closed.');
    await expect(picture).rejects.toThrow('The table closed.');
  });

  it("gives an export minutes once the host's browser says it has started", async () => {
    vi.useFakeTimers();
    try {
      const { sent, pictures } = requests(1);
      const exported = pictures.requestExport({ kind: 'sheets' });
      const id = idOf(sent[0]);
      pictures.hear({ type: 'export-started', id });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(pictures.deliver(id, Buffer.from('zip'))).toBe(true);
      expect((await exported).toString()).toBe('zip');
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up on an export no browser on the host's computer takes", async () => {
    vi.useFakeTimers();
    try {
      const { pictures } = requests(1);
      const exported = pictures.requestExport({ kind: 'images' });
      const failed = expect(exported).rejects.toThrow("No browser on the host's computer");
      await vi.advanceTimersByTimeAsync(20_000);
      await failed;
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes an export only as an upload, not as a picture any browser sends', async () => {
    const { sent, pictures } = requests(1);
    const exported = pictures.requestExport({ kind: 'images' });
    pictures.answer(idOf(sent[0]), Buffer.from('not from the host').toString('base64'));
    await expect(exported).rejects.toThrow(SnapshotError);
  });
});
