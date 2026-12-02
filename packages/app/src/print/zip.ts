// A ZIP file that stores its files as they are. PNG pictures are compressed already,
// so compressing them again would cost time for next to nothing.

export interface ZipEntry {
  /** Path inside the archive, with `/` between folders. */
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** The CRC-32 checksum ZIP keeps for each file. */
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A date and time as MS-DOS writes them, which is how ZIP stores them. */
function dosDateTime(date: Date): [time: number, day: number] {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return [time, day];
}

/** Little-endian fields, as ZIP writes every number. */
class Writer {
  private readonly parts: Uint8Array[] = [];
  length = 0;

  u16(n: number): this {
    return this.bytes(new Uint8Array([n & 0xff, (n >>> 8) & 0xff]));
  }

  u32(n: number): this {
    return this.u16(n & 0xffff).u16(n >>> 16);
  }

  bytes(data: Uint8Array): this {
    this.parts.push(data);
    this.length += data.length;
    return this;
  }

  /** Everything written, in one array. */
  done(): Uint8Array<ArrayBuffer> {
    const all = new Uint8Array(this.length);
    let offset = 0;
    for (const part of this.parts) {
      all.set(part, offset);
      offset += part.length;
    }
    return all;
  }
}

/** Bit 11: file names are UTF-8. */
const UTF8_NAMES = 0x0800;
const VERSION = 20;

/** The fields a file's local header and its central directory entry share. */
function fileFields(
  out: Writer,
  file: { name: Uint8Array; crc: number; size: number },
  when: [number, number],
): void {
  out.u16(VERSION).u16(UTF8_NAMES).u16(0).u16(when[0]).u16(when[1]);
  out.u32(file.crc).u32(file.size).u32(file.size).u16(file.name.length).u16(0);
}

/** Packs files into a ZIP archive, stored without compression. */
export function zip(entries: readonly ZipEntry[], date = new Date()): Uint8Array<ArrayBuffer> {
  const when = dosDateTime(date);
  const out = new Writer();
  const files = entries.map((entry) => {
    const file = {
      name: new TextEncoder().encode(entry.name),
      crc: crc32(entry.data),
      size: entry.data.length,
      offset: out.length,
    };
    fileFields(out.u32(0x04034b50), file, when);
    out.bytes(file.name).bytes(entry.data);
    return file;
  });
  const directory = out.length;
  for (const file of files) {
    fileFields(out.u32(0x02014b50).u16(VERSION), file, when);
    out.u16(0).u16(0).u16(0).u32(0).u32(file.offset).bytes(file.name);
  }
  const directorySize = out.length - directory;
  out.u32(0x06054b50).u16(0).u16(0).u16(files.length).u16(files.length);
  out.u32(directorySize).u32(directory).u16(0);
  return out.done();
}
