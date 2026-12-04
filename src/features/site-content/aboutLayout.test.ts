import { describe, expect, it } from 'vitest';
import { aboutGroups, aboutLayoutFromForm, aboutLink, readAboutLayout } from './aboutLayout';
import { readSiteCopy } from './copy';

describe('About Us layout settings', () => {
  it('falls back from incomplete layouts without dropping other saved groups', () => {
    const layout = readAboutLayout('{"blocks":[{"id":"company","enabled":false}],"closingLink":"/contact"}');
    expect(layout.blocks.map(item => item.id)).toEqual(aboutGroups.blocks);
    expect(layout.closingLink).toBe('/contact');
  });

  it('supports reordered and hidden modules without touching cards', () => {
    const current = readAboutLayout();
    const form = new FormData();
    form.set('group', 'blocks');
    aboutGroups.blocks.forEach((id, index) => {
      form.set('order-' + id, String(aboutGroups.blocks.length - index));
      if (id !== 'company') form.set('enabled-' + id, '1');
    });
    const saved = aboutLayoutFromForm(form, current);
    expect(saved?.blocks[0]?.id).toBe('closing');
    expect(saved?.blocks.find(item => item.id === 'company')?.enabled).toBe(false);
    expect(saved?.partnership).toEqual(current.partnership);
    form.set('order-banner', form.get('order-company')!);
    expect(aboutLayoutFromForm(form, current)).toBeNull();
  });

  it('accepts explicit HTTPS or local links and preserves independently saved copy', () => {
    expect(aboutLink('https://wa.me/12025550124')).toBe('https://wa.me/12025550124');
    expect(aboutLink('/products?season=2026')).toBe('/products?season=2026');
    expect(aboutLink('//example.com')).toBeNull();
    expect(aboutLink('javascript:alert(1)')).toBeNull();
    const copy = readSiteCopy({ 'site_content:about:en': '{"body":"Saved company copy","highlight1Unit":""}' }, 'about', 'en');
    expect(copy.body).toBe('Saved company copy');
    expect(copy.highlight1Unit).toBe('');
  });

  it('defaults the banner button off and saves independent CTA visibility without changing links or layout', () => {
    const current = readAboutLayout('{"closingLink":"/contact"}');
    expect([current.showBannerButton, current.showClosingButton, current.showProductsButton]).toEqual([false, true, true]);

    const form = new FormData();
    form.set('group', 'buttons');
    form.set('showBannerButton', '1');
    form.set('showProductsButton', '1');
    const saved = aboutLayoutFromForm(form, current);
    expect(saved).toEqual({ ...current, showBannerButton: true, showClosingButton: false });
    expect(readAboutLayout(JSON.stringify(saved))).toEqual(saved);
  });

  it('saves display and links for one About module without overwriting the other', () => {
    const current = readAboutLayout('{"bannerLink":"/contact","showBannerButton":true,"closingLink":"/contact#contact-inquiry"}');
    const form = new FormData();
    form.set('group', 'closing');
    form.set('closingLink', '/contact');
    form.set('showProductsButton', '1');
    form.set('productsLink', '/products');
    const saved = aboutLayoutFromForm(form, current);
    expect(saved).toEqual({ ...current, showClosingButton: false, closingLink: '/contact', productsLink: '/products' });

    form.set('group', 'banner');
    form.set('bannerLink', '//example.org');
    expect(aboutLayoutFromForm(form, current)).toBeNull();
    form.set('bannerLink', '');
    expect(aboutLayoutFromForm(form, current)).toEqual({ ...current, bannerLink: '', showBannerButton: false });
  });
});
