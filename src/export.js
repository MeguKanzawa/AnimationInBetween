// Names and frame order for exports. Pure (no DOM), so it's tested in Node; main.js does the
// drawing and the download.

import { DEFAULT_FILE_NAME } from './file-format.js';

// 'frame-0001.png' for the first frame. Numbered from 1 like the dope sheet, and padded to
// at least 4 digits so the files sort in order everywhere (frame-10 would sort before
// frame-2), and wider for scenes with more than 9999 frames.
export function frameFileName(frame, frameCount) {
  const digits = Math.max(4, String(frameCount).length);
  return `frame-${String(frame + 1).padStart(digits, '0')}.png`;
}

// 'bounce.inbetween.json' -> 'bounce'. Used for the zip's name and the folder inside it, so
// unzipping gives a 'bounce' folder instead of spilling frames into Downloads.
// Characters that aren't allowed in file names on some system become '-'.
export function exportBaseName(fileName) {
  const base = String(fileName ?? '')
    .replace(/(\.inbetween)?\.json$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .trim();
  return base && base !== '.' && base !== '..' ? base : DEFAULT_FILE_NAME.replace(/\.inbetween\.json$/, '');
}

// Which scene frame to draw for each exported frame, so the export matches playback:
// "on twos" shows each drawing for 2 frames, so frames 0,1,2,3 draw 0,0,2,2.
export function exportFrames(frameCount, stepping = 1) {
  const step = Math.max(1, Math.floor(stepping));
  return Array.from({ length: frameCount }, (_, f) => Math.floor(f / step) * step);
}
