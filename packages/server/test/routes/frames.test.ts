import { describe, expect, it } from 'vitest';
import { frameSize, frameText } from '../../src/routes/frames.js';

describe('frameText', () => {
  it('reads a message delivered as one buffer', () => {
    expect(frameText(Buffer.from('{"type":"undo"}'))).toBe('{"type":"undo"}');
  });

  it('joins a message delivered in fragments', () => {
    expect(frameText([Buffer.from('{"type":'), Buffer.from('"undo"}')])).toBe('{"type":"undo"}');
  });

  it('reads a message delivered as an ArrayBuffer', () => {
    const bytes = new TextEncoder().encode('{"type":"undo"}');
    expect(frameText(bytes.buffer)).toBe('{"type":"undo"}');
  });
});

describe('frameSize', () => {
  it('counts the bytes of a message in every shape', () => {
    expect(frameSize(Buffer.from('å'))).toBe(2);
    expect(frameSize([Buffer.from('ab'), Buffer.from('c')])).toBe(3);
    expect(frameSize(new TextEncoder().encode('abcd').buffer)).toBe(4);
  });
});
