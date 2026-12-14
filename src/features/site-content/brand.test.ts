import { describe, expect, it } from 'vitest';
import { displayFxfBrand, publicStoreName } from './brand';
import { readSiteCopy } from './copy';
import { renderMarkdown } from '../pages/markdown';

describe('FXF public brand', () => {
  it('keeps FXF fixed without changing other store configurations', () => {
    expect(publicStoreName('FXF', 'FXFSource')).toBe('FXF');
    expect(publicStoreName('FXF', 'A stale setting')).toBe('FXF');
    expect(publicStoreName('Other shop', 'Custom storefront')).toBe('Custom storefront');
  });

  it('changes old public spellings without rewriting addresses or keys', () => {
    expect(displayFxfBrand('关于FXFSource | About FXF Source. FXFSOURCE®')).toBe('关于FXF | About FXF. FXF®');
    const identifiers = 'fxfsource.com https://www.fxfsource.com/FXFSource?q=FXFSource /images/FXFSource/logo.webp sales@fxfsource.com FXFSource.webp';
    expect(displayFxfBrand(identifiers)).toBe(identifiers);
  });

  it('maps saved bilingual copy but leaves contact and image references intact', () => {
    const saved = { 'site_content:about:en': '{"title":"About FXFSource","body":"FXFSource supplies jerseys."}',
      'site_content:about:zh-CN': '{"title":"关于FXFSource"}',
      'site_content:contact:en': '{"contactEmail":"FXFSource@fxfsource.com","imageAlt":"FXFSource photo"}' };
    expect(readSiteCopy(saved, 'about', 'en')).toMatchObject({ title: 'About FXF', body: 'FXF supplies jerseys.' });
    expect(readSiteCopy(saved, 'about', 'zh-CN').title).toBe('关于FXF');
    expect(readSiteCopy(saved, 'contact', 'en')).toMatchObject({ contactEmail: 'FXFSource@fxfsource.com', imageAlt: 'FXF photo' });
    const html = renderMarkdown('[About FXFSource](https://www.fxfsource.com/FXFSource) ![FXFSource photo](/images/FXFSource/photo.webp)', { displayText: displayFxfBrand });
    expect(html).toContain('href="https://www.fxfsource.com/FXFSource">About FXF</a>');
    expect(html).toContain('src="/images/FXFSource/photo.webp"');
    expect(html).toContain('alt="FXF photo"');
  });

  it('updates the known English catalog introduction while keeping merchant edits and Chinese copy', () => {
    const oldIntro = 'Explore our soccer jersey collection for individual purchases, team orders and wholesale sourcing. Browse available styles, compare product details and discover customization options.';
    expect(readSiteCopy({ 'site_content:products:en': JSON.stringify({ intro: oldIntro }) }, 'products', 'en').intro)
      .toContain('shortlist the exact listings');
    const edited = { 'site_content:products:en': '{"intro":"Updated wholesale catalog copy."}',
      'site_content:products:zh-CN': '{"intro":"自定义商品介绍。"}' };
    expect(readSiteCopy(edited, 'products', 'en').intro).toBe('Updated wholesale catalog copy.');
    expect(readSiteCopy(edited, 'products', 'zh-CN').intro).toBe('自定义商品介绍。');
  });
});
