import { readImageDimensions } from '../media/dimensions';

export const PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
export const PRODUCT_IMAGE_BATCH = 30;
export const PRODUCT_IMAGE_BATCH_BYTES = 60 * 1024 * 1024;
export const PRODUCT_IMAGE_TYPE = 'image/webp';
export const PRODUCT_IMAGE_LONG_EDGE = 2400;
const MAX_PIXELS = 32_000_000;

const ascii = (bytes: Uint8Array, offset: number, length: number) =>
  String.fromCharCode(...bytes.subarray(offset, offset + length));

/** Check the RIFF envelope and the image-bearing chunks, including transparent and animated WebP. */
export function webpImage(bytes: Uint8Array): boolean {
  if (bytes.length < 26 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(4, true) + 8 !== bytes.length) return false;
  const picture = (type: string, offset: number, count: number) =>
    (type === 'VP8 ' && count > 10 && bytes[offset + 3] === 0x9d && bytes[offset + 4] === 1 && bytes[offset + 5] === 0x2a) ||
    (type === 'VP8L' && count > 5 && bytes[offset] === 0x2f);
  const hasPicture = (start: number, end: number, frames: boolean): boolean => {
    let found = false;
    let offset = start;
    while (offset + 8 <= end) {
      const type = ascii(bytes, offset, 4);
      const count = view.getUint32(offset + 4, true);
      const payload = offset + 8;
      offset = payload + count + (count % 2);
      if (offset > end) return false;
      if (picture(type, payload, count)) found = true;
      if (frames && type === 'ANMF') {
        if (count < 25 || !hasPicture(payload + 16, payload + count, false)) return false;
        found = true;
      }
    }
    return found && offset === end;
  };
  return hasPicture(12, bytes.length, true);
}

export function productImageFormat(bytes: Uint8Array): 'image/webp' | 'image/jpeg' | 'image/png' | null {
  const dimensions = readImageDimensions(bytes);
  if (!dimensions || dimensions.width * dimensions.height > MAX_PIXELS) return null;
  if (webpImage(bytes)) return 'image/webp';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9) return 'image/jpeg';
  if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG' && ascii(bytes, bytes.length - 8, 4) === 'IEND') return 'image/png';
  return null;
}

export class ProductImageInputError extends Error {}
