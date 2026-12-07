import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createZip, crc32, dosDateTime } from '../src/zip.js';
import { frameFileName, exportBaseName, exportFrames } from '../src/export.js';

const text = (s) => new TextEncoder().encode(s);
const DATE = new Date(2026, 11, 6, 14, 30, 42); // 6 Dec 2026, 14:30:42 local

// A small zip reader, the way unzip tools read: find the end record, follow the central
// directory, and from each entry jump to its local header and data.
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50, 'end of central directory record');
  const count = view.getUint16(end + 10, true);
  const dirSize = view.getUint32(end + 12, true);
  let at = view.getUint32(end + 16, true);
  assert.equal(at + dirSize, end, 'the central directory ends where the end record starts');
  const files = [];
  for (let i = 0; i < count; i++) {
    assert.equal(view.getUint32(at, true), 0x02014b50, 'central directory header');
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const offset = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    assert.equal(view.getUint32(offset, true), 0x04034b50, `${name}: local header`);
    const localNameLength = view.getUint16(offset + 26, true);
    const dataStart = offset + 30 + localNameLength + view.getUint16(offset + 28, true);
    const data = bytes.subarray(dataStart, dataStart + size);
    files.push({ name, method, crc, data, flags: view.getUint16(at + 8, true) });
    at += 46 + nameLength;
  }
  return files;
}

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(text('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
});

test('a zip of two files reads back exactly, stored, with UTF-8 names', () => {
  const files = [
    { name: 'bounce/frame-0001.png', data: text('first') },
    { name: 'bounce/frame-0002.png', data: new Uint8Array([0, 255, 1, 254]) },
  ];
  const read = readZip(createZip(files, { date: DATE }));
  assert.deepEqual(read.map((f) => f.name), ['bounce/frame-0001.png', 'bounce/frame-0002.png']);
  for (const [i, f] of read.entries()) {
    assert.deepEqual([...f.data], [...files[i].data]);
    assert.equal(f.crc, crc32(files[i].data));
    assert.equal(f.method, 0); // stored
    assert.equal(f.flags & 0x0800, 0x0800); // UTF-8 names
  }
});

test('non-ASCII file names survive', () => {
  const [file] = readZip(createZip([{ name: 'ボール/frame-0001.png', data: text('x') }], { date: DATE }));
  assert.equal(file.name, 'ボール/frame-0001.png');
});

test('an empty zip is valid (just the end record)', () => {
  assert.equal(createZip([], { date: DATE }).length, 22);
  assert.deepEqual(readZip(createZip([], { date: DATE })), []);
});

test('the same files and date give the same bytes', () => {
  const files = [{ name: 'a.png', data: text('a') }];
  assert.deepEqual(createZip(files, { date: DATE }), createZip(files, { date: DATE }));
});

test('dosDateTime packs local time in 2-second steps', () => {
  const { time, date } = dosDateTime(DATE);
  assert.equal(time >> 11, 14);
  assert.equal((time >> 5) & 63, 30);
  assert.equal((time & 31) * 2, 42);
  assert.equal((date >> 9) + 1980, 2026);
  assert.equal((date >> 5) & 15, 12);
  assert.equal(date & 31, 6);
  assert.equal(dosDateTime(new Date(1970, 0, 1)).date >> 9, 0); // before 1980: clamped
});

test('data that is not bytes is refused', () => {
  assert.throws(() => createZip([{ name: 'a', data: 'text' }]), /Uint8Array/);
});

// ---- names and frames

test('frame file names are 1-based, padded, and sort in order', () => {
  assert.equal(frameFileName(0, 48), 'frame-0001.png');
  assert.equal(frameFileName(47, 48), 'frame-0048.png');
  assert.equal(frameFileName(0, 12000), 'frame-00001.png'); // wider for long scenes
  const names = Array.from({ length: 12 }, (_, f) => frameFileName(f, 12));
  assert.deepEqual([...names].sort(), names);
});

test('export base names come from the scene file name, made safe', () => {
  assert.equal(exportBaseName('bounce.inbetween.json'), 'bounce');
  assert.equal(exportBaseName('walk cycle.json'), 'walk cycle');
  assert.equal(exportBaseName('a/b:c?.json'), 'a-b-c-');
  assert.equal(exportBaseName('untitled.inbetween.json'), 'untitled');
  assert.equal(exportBaseName('.json'), 'untitled');
  assert.equal(exportBaseName('..'), 'untitled');
});

test('exported frames follow the stepping, like playback', () => {
  assert.deepEqual(exportFrames(5), [0, 1, 2, 3, 4]);
  assert.deepEqual(exportFrames(5, 2), [0, 0, 2, 2, 4]);
  assert.deepEqual(exportFrames(7, 3), [0, 0, 0, 3, 3, 3, 6]);
});
