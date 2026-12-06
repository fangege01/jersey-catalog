import { describe, expect, it } from 'vitest';
import { withDisplayImageSizes } from './displayImage';

const key = 'media/4fd11fabdf145bed1846.webp';
const image = { src: '/images/' + key, alt: 'Jersey workshop', priority: true };

describe('landing page image sizes', () => {
  it('adds prepared WebP candidates and keeps the original URL and ALT', () => {
    const sized = withDisplayImageSizes(key, image, '530px');
    expect(sized).toMatchObject({ ...image, sizes: '530px' });
    expect(sized.srcset).toMatch(/\/teal\/responsive\/\S+\.webp 480w,/);
    expect(sized.srcset).toMatch(/\.webp 1672w$/);
  });

  it('includes the native original when no full-width derivative is packaged', () => {
    const stock = 'media/dbbf7fc84c609101ac35.webp';
    const src = 'https://assets.example.com/' + stock;
    expect(withDisplayImageSizes(stock, { ...image, src }, '530px').srcset?.endsWith(src + ' 1448w')).toBe(true);
  });

  it('retains existing delivery and leaves replacement photos alone', () => {
    const configured = { ...image, srcset: '/existing.webp 768w', sizes: '768px' };
    expect(withDisplayImageSizes(key, configured, '530px')).toBe(configured);
    expect(withDisplayImageSizes('media/replacement.webp', image, '530px')).toBe(image);
    expect(withDisplayImageSizes('constructor', image, '530px')).toBe(image);
  });
});
