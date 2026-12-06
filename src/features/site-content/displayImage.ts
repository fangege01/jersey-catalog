import variants from './displayImageVariants.json';
import type { StorefrontImage } from '../storefront/models';

const displayVariants: Record<string, { sourceWidth: number; variants: Record<string, string> }> = variants;

// Originals stay selected in the admin and are still used in metadata. These
// bundled derivatives apply only to exact, immutable keys on these landing
// pages when the existing image delivery did not provide a responsive set.
export function withDisplayImageSizes(key: string, image: StorefrontImage, sizes: string): StorefrontImage {
  const prepared = Object.hasOwn(displayVariants, key) ? displayVariants[key] : undefined;
  if (!prepared || image.srcset) return image;

  const candidates = Object.entries(prepared.variants).map(([width, file]) =>
    `/teal/responsive/${file} ${width}w`);
  if (!Object.hasOwn(prepared.variants, prepared.sourceWidth)) {
    candidates.push(`${image.src} ${prepared.sourceWidth}w`);
  }
  return { ...image, srcset: candidates.join(', '), sizes };
}
