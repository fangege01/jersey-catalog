import { describe, expect, it } from 'vitest';
import { readSiteCopy } from './copy';
import { readSupplyLayout, supplyLayoutFromForm } from './supply';

describe('supply settings', () => {
  it('keeps all services visible on legacy and invalid settings', () => {
    const defaults = readSupplyLayout();
    expect(defaults.services.map(item => item.enabled)).toEqual([true, true, true, true]);
    expect(readSupplyLayout('invalid JSON')).toEqual(defaults);
    expect(readSupplyLayout('{"gallery":["factoryGallery2","factoryGallery2","factoryWarehouse"]}')).toEqual(defaults);
  });

  it('round-trips service visibility and the two ordering groups', () => {
    const form = new FormData();
    const defaults = readSupplyLayout();
    defaults.services.forEach(({ id }, index) => {
      form.set('service-order-' + id, String(4 - index));
      if (id !== 'printing') form.set('service-enabled-' + id, '1');
    });
    defaults.gallery.forEach((id, index) => form.set('gallery-order-' + id, String(3 - index)));
    const saved = supplyLayoutFromForm(form);
    expect(saved?.gallery).toEqual(['factoryGallery3', 'factoryGallery2', 'factoryWarehouse']);
    expect(saved?.services.map(item => item.id)).toEqual(['packing', 'quality', 'printing', 'overview']);
    expect(saved?.services.find(item => item.id === 'printing')?.enabled).toBe(false);
    expect(readSupplyLayout(JSON.stringify(saved))).toEqual(saved);
    form.set('service-order-printing', '4');
    expect(supplyLayoutFromForm(form)).toBeNull();
  });

  it('updates old defaults while preserving customized and explicitly saved copy', () => {
    const settings = { 'site_content:home:en': JSON.stringify({
      teamCalloutTitle: 'Team order for your school',
      teamTag3: 'Team Quantities',
      supplyLink: 'Explore supply and quality',
    }) };
    const revised = readSiteCopy(settings, 'home', 'en');
    expect(revised.teamCalloutTitle).toBe('Team order for your school');
    expect(revised.teamTag3).toBe('Team Order Quantity');
    expect(revised.supplyLink).toBe('Explore Our Supply & Quality');
    expect(readSiteCopy({ 'site_content:home:en': '{"teamTag3":"Team Quantities","supplyTeamVersion":"1"}' }, 'home', 'en').teamTag3)
      .toBe('Team Quantities');
  });
});
