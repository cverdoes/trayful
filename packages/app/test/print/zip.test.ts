import { describe, expect, it } from 'vitest';
import { crc32, zip } from '../../src/print/zip';

const text = (s: string) => new TextEncoder().encode(s);

/** Reads back the files of a stored ZIP through its central directory, as an unzip tool does. */
function unzip(archive: Uint8Array): Record<string, string> {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const end = archive.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(archive.subarray(at + 46, at + 46 + nameLength));
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + view.getUint16(local + 26, true);
    const data = archive.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    files[name] = new TextDecoder().decode(data);
    at += 46 + nameLength;
  }
  return files;
}

describe('crc32', () => {
  it('gives the checksum every ZIP tool expects', () => {
    expect(crc32(text('hello'))).toBe(0x3610a686);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe('zip', () => {
  it('stores files in folders so that they read back unchanged', () => {
    const archive = zip([
      { name: 'card/card.harvest-front.png', data: text('front') },
      { name: 'card/back.png', data: text('bäck') },
    ]);
    expect(unzip(archive)).toEqual({
      'card/card.harvest-front.png': 'front',
      'card/back.png': 'bäck',
    });
  });

  it('makes an empty archive with nothing in it', () => {
    expect(unzip(zip([]))).toEqual({});
  });
});
