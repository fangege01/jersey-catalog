import type { ProductImageSources } from '../products/image';

const HERO_WIDTHS = [480, 768, 1080] as const;
const HERO_PATH = '/api/home-image/v1';

export function isHomeImageKey(key: string) {
  return /^media\/(?:[\w.-]+\/)*[\w.-]+\.(?:webp|png|jpe?g|avif)$/i.test(key)
    && key.length <= 250 && key.split('/').every(part => part !== '.' && part !== '..');
}

export function isHomeImageWidth(width: string) {
  return HERO_WIDTHS.some(candidate => String(candidate) === width);
}

export function homeHeroSources(key: string, original: ProductImageSources, sizes: string, available: boolean) {
  if (!available || !isHomeImageKey(key)) return original;
  return {
    src: original.src,
    srcset: HERO_WIDTHS.map(width => `${HERO_PATH}/${width}/${key} ${width}w`).join(', '),
    sizes,
  };
}
