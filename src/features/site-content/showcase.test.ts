import { describe, expect, it } from 'vitest';
import { readCaseOptions } from './showcase';
import { legacyTeamwearHeading, refreshTeamwearCopy, teamwearHeading } from './teamwearCopy';

describe('teamwear showcase content', () => {
  it('refreshes legacy copy without changing custom copy or carousel settings', () => {
    const options = readCaseOptions(JSON.stringify({
      copy: {
        en: { ...legacyTeamwearHeading, title: 'Our custom heading' },
        'zh-CN': legacyTeamwearHeading,
      },
      autoplay: true, interval: 9000, arrows: false, dots: false,
    }));
    expect(options.copy.en).toEqual({ ...teamwearHeading.en, title: 'Our custom heading' });
    expect(options.copy['zh-CN']).toEqual(teamwearHeading['zh-CN']);
    expect(options).toMatchObject({ autoplay: true, interval: 9000, arrows: false, dots: false });
  });

  it('ties the refreshed copy to the existing image and preserves edited fields', () => {
    const imageKey = 'media/1001d2ff2c5f48390a96.webp';
    const oldTitle = 'Football Jersey Designs & Colorways';
    expect(refreshTeamwearCopy(imageKey, 'title', oldTitle, 'en')).toBe('Training & Matchwear');
    expect(refreshTeamwearCopy(imageKey, 'title', 'Edited title', 'en')).toBe('Edited title');
    expect(refreshTeamwearCopy('media/new-team.webp', 'title', oldTitle, 'en')).toBe(oldTitle);
  });
});
