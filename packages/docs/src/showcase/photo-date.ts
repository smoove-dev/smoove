const EXIF_DIRECTORY = 0x8769;
const DATE_TIME_ORIGINAL = 0x9003;

/**
 * The day a photo was taken, such as "2026-05-14", from the Exif data of a JPEG.
 * Null for other files, and when the date is missing or damaged.
 */
export function readPhotoDate(bytes: ArrayBuffer): string | null {
  try {
    return findDate(new DataView(bytes));
  } catch {
    // Reading past the end of a file that was cut short.
    return null;
  }
}

function findDate(view: DataView): string | null {
  if (view.getUint16(0) !== 0xffd8) return null;
  // A JPEG is a row of segments: a marker, then a length that counts itself.
  let at = 2;
  while (view.getUint8(at) === 0xff) {
    const marker = view.getUint8(at + 1);
    // The picture itself starts here.
    if (marker === 0xda) return null;
    // "Exif"
    if (marker === 0xe1 && view.getUint32(at + 4) === 0x45786966) {
      return dateFromTiff(new DataView(view.buffer, at + 10));
    }
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

/** Exif data has the shape of a TIFF file. All its offsets count from its start. */
function dateFromTiff(tiff: DataView): string | null {
  const littleEndian = tiff.getUint16(0) === 0x4949;
  const find = (directory: number, tag: number): number | null => {
    const count = tiff.getUint16(directory, littleEndian);
    for (let i = 0; i < count; i++) {
      const entry = directory + 2 + i * 12;
      if (tiff.getUint16(entry, littleEndian) === tag) {
        return tiff.getUint32(entry + 8, littleEndian);
      }
    }
    return null;
  };

  const exif = find(tiff.getUint32(4, littleEndian), EXIF_DIRECTORY);
  const date = exif === null ? null : find(exif, DATE_TIME_ORIGINAL);
  if (date === null) return null;
  // "2026:05:14 18:20:00", then a zero.
  let text = "";
  for (let i = 0; i < 19; i++) text += String.fromCharCode(tiff.getUint8(date + i));
  const match = /^(\d{4}):(0[1-9]|1[0-2]):(0[1-9]|[12]\d|3[01]) /.exec(text);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}
