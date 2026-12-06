import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { errorReply, errorText } from '../../src/play/errors.js';
import { failure } from '../../src/mcp/context.js';

/** The error Node gives for a file that is not there, naming its full path. */
async function missingFile(): Promise<{ err: unknown; file: string }> {
  const file = path.join(os.tmpdir(), 'trayful-no-such-folder', 'secret.yaml');
  try {
    await readFile(file);
  } catch (err) {
    return { err, file };
  }
  throw new Error('The file was there after all.');
}

describe('errorText', () => {
  it("passes Trayful's own messages on as they are", () => {
    expect(errorText(new Error('There is no component "x".'))).toBe('There is no component "x".');
    expect(errorText('plain')).toBe('plain');
  });

  it('says what failed in a file-system error, not where', async () => {
    const { err, file } = await missingFile();
    expect(errorText(err)).toBe('Trayful could not open "secret.yaml" (ENOENT).');
    expect(errorText(err)).not.toContain(file);
  });

  it('keeps file paths out of MCP answers and socket replies', async () => {
    const { err, file } = await missingFile();
    const answer = failure(err);
    expect(answer.isError).toBe(true);
    expect(JSON.stringify(answer)).not.toContain(file);
    expect(errorReply(err).type).toBe('error');
    expect(JSON.stringify(errorReply(err))).not.toContain(file);
  });
});
