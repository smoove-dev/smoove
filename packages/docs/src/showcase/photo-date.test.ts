import { describe, expect, it } from "vitest";
import { readPhotoDate } from "./photo-date";

/** A JPEG's first bytes: an Exif segment that holds `date`, or no date tag for null. */
function jpeg(date: string | null, littleEndian: boolean): ArrayBuffer {
  // Tiff header, then a directory that points to the Exif one, then that one, then the text.
  const tiff = new DataView(new ArrayBuffer(64));
  const u16 = (at: number, v: number) => tiff.setUint16(at, v, littleEndian);
  const u32 = (at: number, v: number) => tiff.setUint32(at, v, littleEndian);
  u16(0, littleEndian ? 0x4949 : 0x4d4d);
  u16(2, 42);
  u32(4, 8);
  u16(8, 1);
  u16(10, 0x8769);
  u16(12, 4);
  u32(14, 1);
  u32(18, 26);
  u32(22, 0);
  u16(26, 1);
  u16(28, date === null ? 0x9000 : 0x9003);
  u16(30, 2);
  u32(32, 20);
  u32(36, 44);
  u32(40, 0);
  const text = date ?? "";
  for (let i = 0; i < text.length; i++) tiff.setUint8(44 + i, text.charCodeAt(i));

  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...new Uint8Array(tiff.buffer)];
  const length = exif.length + 2;
  // An app segment comes first in many files.
  const jfif = [0xff, 0xe0, 0, 4, 1, 1];
  const bytes = [0xff, 0xd8, ...jfif, 0xff, 0xe1, length >> 8, length & 0xff, ...exif, 0xff, 0xda];
  return new Uint8Array(bytes).buffer;
}

describe("readPhotoDate", () => {
  it.each([
    ["little endian", true],
    ["big endian", false],
  ])("reads when a photo was taken, in %s", (_order, littleEndian) => {
    expect(readPhotoDate(jpeg("2026:05:14 18:20:00", littleEndian))).toBe("2026-05-14");
  });

  it("is null without a date", () => {
    expect(readPhotoDate(jpeg(null, true))).toBeNull();
    expect(readPhotoDate(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]).buffer)).toBeNull();
  });

  it("is null for the blank date some cameras write", () => {
    expect(readPhotoDate(jpeg("0000:00:00 00:00:00", true))).toBeNull();
    expect(readPhotoDate(jpeg("                   ", true))).toBeNull();
  });

  it("is null for a PNG", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(readPhotoDate(png.buffer)).toBeNull();
  });

  it("is null for a file cut short, wherever it ends", () => {
    const whole = jpeg("2026:05:14 18:20:00", true);
    const dateEnd = whole.byteLength - 2 - 1;
    for (let end = 0; end < dateEnd; end++) {
      expect(readPhotoDate(whole.slice(0, end)), `cut at ${end}`).toBeNull();
    }
  });
});
