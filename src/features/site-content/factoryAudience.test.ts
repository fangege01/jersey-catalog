import { describe, expect, it } from 'vitest';
import { audienceDefaults, readFactoryAudience } from './factoryAudience';
import { factoryClosingDefaults, factoryClosingFromForm, readFactoryClosing } from './factoryClosing';

describe('Factory audience settings', () => {
  it('ships four visible defaults and recovers from malformed JSON or duplicate IDs', () => {
    expect(readFactoryAudience('broken')).toEqual(audienceDefaults);
    const card = audienceDefaults.cards[0];
    expect(readFactoryAudience(JSON.stringify({ cards: [card, card] })).cards).toHaveLength(4);
    expect(audienceDefaults.cards.every(item => item.enabled)).toBe(true);
  });
  it('preserves intentional empty and disabled states and sorts deterministically', () => {
    expect(readFactoryAudience('{"enabled":false,"cards":[]}')).toMatchObject({ enabled:false, cards:[] });
    const [first,second] = audienceDefaults.cards;
    expect(readFactoryAudience(JSON.stringify({ cards: [first, { ...second, position:1, mediaId:null }] })).cards.map(item=>item.id))
      .toEqual([second.id,first.id]);
  });
});

describe('Factory closing settings', () => {
  function form() {
    const result = new FormData();
    for (const [key,value] of Object.entries(factoryClosingDefaults)) {
      result.set(key, value === true ? '1' : String(value));
    }
    return result;
  }
  it('defaults to the existing contact form and site WhatsApp configuration', () => {
    expect(readFactoryClosing('broken')).toEqual(factoryClosingDefaults);
    expect(factoryClosingFromForm(form())).toEqual(factoryClosingDefaults);
  });
  it.each(['javascript:alert(1)', '//example.com', 'https://wa.me/unavailable', 'https://example.com'])('rejects an invalid WhatsApp link %s', url => {
    const input = form();
    input.set('whatsappLink', url);
    expect(factoryClosingFromForm(input)).toBeNull();
    expect(readFactoryClosing(JSON.stringify({ whatsappLink: url })).whatsappLink).toBe('');
  });
  it('rejects unsafe quote links and permits validated custom WhatsApp links', () => {
    const input = form();
    input.set('quoteLink', '//example.com');
    expect(factoryClosingFromForm(input)).toBeNull();
    input.set('quoteLink', '/contact?topic=wholesale#contact-inquiry');
    input.set('whatsappLink', 'https://wa.me/12025550124');
    input.delete('enabled');
    expect(factoryClosingFromForm(input)).toMatchObject({ enabled:false, quoteLink:'/contact?topic=wholesale#contact-inquiry', whatsappLink:'https://wa.me/12025550124' });
  });
});
