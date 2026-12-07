// A minimal zip writer: files are STORED (no compression), which is all a PNG sequence
// needs, since PNG data is already compressed and deflating it again saves almost nothing.
// This saves pulling in JSZip: the project has no build step or dependencies.
//
// Format (PKWARE APPNOTE.TXT, sections 4.3.7, 4.3.12, 4.3.16), all numbers little-endian:
//   for each file:  local file header + name + data
//   then:           a central directory (one header per file, pointing back at its local header)
//   then:           the end of central directory record (where the directory is, how many files)
// Without ZIP64, a zip holds at most 65535 files and 4 GB, far more than any frame export.

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL_DIR = 0x06054b50;
const VERSION = 20; // 2.0: the version that introduced folders in names; every unzip tool reads it
const UTF8_NAMES = 0x0800; // general purpose flag bit 11: file names are UTF-8
const STORED = 0; // compression method 0: no compression
const MAX_ENTRIES = 0xffff;
const MAX_BYTES = 0xffffffff;

// CRC-32 (the zip/PNG polynomial 0xEDB88320), with the usual 256-entry lookup table.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Zip dates are MS-DOS dates: local time, 2-second steps, years 1980 to 2107.
export function dosDateTime(date) {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

// files: [{ name: 'folder/frame-0001.png', data: Uint8Array }] -> the zip file's bytes.
// `date` is stamped on every file (a parameter so tests get the same bytes every run).
export function createZip(files, { date = new Date() } = {}) {
  if (files.length > MAX_ENTRIES) throw new Error(`a zip can hold at most ${MAX_ENTRIES} files`);
  const encoder = new TextEncoder();
  const stamp = dosDateTime(date);
  const entries = files.map(({ name, data }) => {
    if (!(data instanceof Uint8Array)) throw new Error(`${name}: data must be a Uint8Array`);
    return { name: encoder.encode(name), data, crc: crc32(data) };
  });

  const localSize = entries.reduce((n, e) => n + 30 + e.name.length + e.data.length, 0);
  const centralSize = entries.reduce((n, e) => n + 46 + e.name.length, 0);
  const total = localSize + centralSize + 22;
  if (total > MAX_BYTES) throw new Error('the frames are too big for one zip file (over 4 GB)');

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let at = 0;
  const u16 = (v) => {
    view.setUint16(at, v, true);
    at += 2;
  };
  const u32 = (v) => {
    view.setUint32(at, v, true);
    at += 4;
  };
  const bytes = (b) => {
    out.set(b, at);
    at += b.length;
  };

  // The fields both headers share, in the same order in both.
  const common = (e) => {
    u16(VERSION); // version needed to extract
    u16(UTF8_NAMES);
    u16(STORED);
    u16(stamp.time);
    u16(stamp.date);
    u32(e.crc);
    u32(e.data.length); // compressed size: the same, since it's stored
    u32(e.data.length); // uncompressed size
    u16(e.name.length);
    u16(0); // extra field length
  };

  for (const e of entries) {
    e.offset = at; // the central directory points back here
    u32(LOCAL_HEADER);
    common(e);
    bytes(e.name);
    bytes(e.data);
  }

  const centralStart = at;
  for (const e of entries) {
    u32(CENTRAL_HEADER);
    u16(VERSION); // version made by (0 in the high byte = MS-DOS attributes, the plainest)
    common(e);
    u16(0); // file comment length
    u16(0); // disk number where the file starts
    u16(0); // internal attributes
    u32(0); // external attributes
    u32(e.offset);
    bytes(e.name);
  }

  u32(END_OF_CENTRAL_DIR);
  u16(0); // this disk's number
  u16(0); // disk where the central directory starts
  u16(entries.length); // entries on this disk
  u16(entries.length); // entries in total
  u32(centralSize);
  u32(centralStart); // where the central directory starts
  u16(0); // zip comment length
  return out;
}
