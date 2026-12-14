import { describe, expect, it } from 'vitest';
import { attribution, isAnalyticsPath, isAutomatedTraffic, isTrafficPath, trafficLabel } from './events';
import { procurementPaths } from '../site-content/procurementPaths';
import { parseAdPixels, storedAdPixels } from './pixelSettings';
import { readTrafficFilters } from './report';
import { trafficPeriod } from './period';

describe('traffic collection', () => {
  it('only collects allowlisted public storefront paths', () => {
    expect(isTrafficPath('/products/argentina-home')).toBe(true);
    expect(isTrafficPath('/admin/traffic')).toBe(false);
    expect(isTrafficPath('/products/argentina-home?token=secret')).toBe(false);
    expect(isAnalyticsPath(procurementPaths.bulk)).toBe(true);
    expect(isAnalyticsPath('/guides/not-published')).toBe(false);
    expect(isTrafficPath(procurementPaths.bulk)).toBe(false);
  });

  it('uses paid signals before referrals and distinguishes organic and AI sources', () => {
    expect(attribution({ referrer: 'www.bing.com' }).channel).toBe('organic');
    expect(attribution({ referrer: 'www.bing.com', adClick: true }).channel).toBe('paid');
    expect(attribution({ referrer: 'chatgpt.com' }).channel).toBe('ai');
    expect(attribution({ referrer: 'chatgpt.com.example.net' }).channel).toBe('referral');
    expect(attribution({}).channel).toBe('direct');
  });


  it.each([
    [{ referrer: 'WWW.CHATGPT.COM' }, 'ai', 'www.chatgpt.com'],
    [{ referrer: 'chat.openai.com' }, 'ai', 'chat.openai.com'],
    [{ source: ' CHATGPT.COM ' }, 'ai', 'chatgpt.com'],
    [{ source: 'chatgpt' }, 'ai', 'chatgpt'],
    [{ source: 'chatgpt', referrer: 'chat.openai.com' }, 'ai', 'chat.openai.com'],
    [{ source: 'newsletter', referrer: 'chatgpt.com' }, 'ai', 'chatgpt.com'],
    [{ source: 'chatgpt.com', referrer: 'claude.ai' }, 'ai', 'chatgpt.com'],
    [{ referrer: 'www.claude.ai' }, 'ai', 'www.claude.ai'],
    [{ source: 'claude.ai' }, 'ai', 'claude.ai'],
    [{ referrer: 'gemini.google.com' }, 'ai', 'gemini.google.com'],
    [{ referrer: 'grok.com' }, 'ai', 'grok.com'],
    [{ source: 'www.grok.com' }, 'ai', 'www.grok.com'],
    [{ referrer: 'www.perplexity.ai' }, 'ai', 'www.perplexity.ai'],
    [{ referrer: 'copilot.microsoft.com' }, 'ai', 'copilot.microsoft.com'],
    [{ referrer: 'META.AI' }, 'ai', 'meta.ai'],
    [{ referrer: 'www.meta.ai' }, 'ai', 'www.meta.ai'],
    [{ referrer: 'muse.ai' }, 'ai', 'muse.ai'],
    [{ referrer: 'www.muse.ai' }, 'ai', 'www.muse.ai'],
    [{ source: 'meta.ai' }, 'ai', 'meta.ai'],
    [{ source: 'meta-ai' }, 'ai', 'meta-ai'],
    [{ source: 'meta_ai' }, 'ai', 'meta_ai'],
    [{ source: 'meta-muse', referrer: 'muse.ai' }, 'ai', 'muse.ai'],
    [{ source: 'muse' }, 'referral', 'muse'],
    [{ source: 'meta', medium: 'social' }, 'social', 'meta'],
    [{ referrer: 'l.facebook.com' }, 'social', 'l.facebook.com'],
    [{ referrer: 'l.instagram.com' }, 'social', 'l.instagram.com'],
    [{ referrer: 'meta.ai.example.com' }, 'referral', 'meta.ai.example.com'],
    [{ referrer: 'fake-meta.ai' }, 'referral', 'fake-meta.ai'],
    [{ source: 'fake-muse.ai' }, 'referral', 'fake-muse.ai'],
    [{ source: 'meta_ai', medium: 'paid_social', referrer: 'meta.ai' }, 'paid', 'meta_ai'],
    [{ referrer: 'other.chatgpt.com' }, 'referral', 'other.chatgpt.com'],
    [{ referrer: 'chatgpt.com.example.com' }, 'referral', 'chatgpt.com.example.com'],
    [{ source: 'fake-chatgpt.com' }, 'referral', 'fake-chatgpt.com'],
    [{ source: 'chatgpt/.com' }, 'referral', 'chatgpt.com'],
    [{ referrer: 'www.google.com' }, 'organic', 'google.com'],
    [{ referrer: 'www.google.co.uk' }, 'organic', 'google.co.uk'],
    [{ referrer: 'bing.com' }, 'organic', 'bing.com'],
    [{ referrer: 'search.yahoo.com' }, 'organic', 'yahoo.com'],
    [{ referrer: 'duckduckgo.com' }, 'organic', 'duckduckgo.com'],
    [{ referrer: 'www.baidu.com' }, 'organic', 'baidu.com'],
    [{ referrer: 'yandex.ru' }, 'organic', 'yandex.ru'],
    [{ source: 'google', medium: 'organic' }, 'organic', 'google'],
    [{ referrer: 'google.com.example.com' }, 'referral', 'google.com.example.com'],
    [{ referrer: 'mail.google.com' }, 'referral', 'mail.google.com'],
    [{ source: 'google', medium: 'cpc', referrer: 'chatgpt.com' }, 'paid', 'google'],
    [{ source: 'chatgpt.com', adClick: true }, 'paid', 'chatgpt.com'],
    [{ source: 'facebook', medium: 'paid_social' }, 'paid', 'facebook'],
    [{ referrer: 'x.com' }, 'social', 'x.com'],
    [{}, 'direct', ''],
  ])('attributes %j to %s', (signals, channel, source) => {
    expect(attribution(signals)).toEqual({ channel, source });
  });

  it.each(['OAI-SearchBot/1.0', 'GPTBot/1.0', 'ClaudeBot/1.0', 'Googlebot/2.1',
    'ChatGPT-User/1.0', 'HeadlessChrome/1.0', 'meta-webindexer/1.1',
    'Mozilla/5.0 (compatible; Meta-ExternalAgent/1.1; +https://www.facebook.com/)',
    'Meta-ExternalFetcher/1.1'])('excludes automated traffic %s', (ua) => {
    expect(isAutomatedTraffic(ua)).toBe(true);
  });

  it.each(['Mozilla/5.0 Chrome/140.0', 'Mozilla/5.0 [FBAN/FB4A;FBAV/1.0;]',
    'Mozilla/5.0 Instagram 1.0', 'unrelated-meta-webindexer/1.0', 'meta-externalagent-extra/1.0'])
    ('keeps ordinary or unrelated user agents %s', (ua) => {
      expect(isAutomatedTraffic(ua)).toBe(false);
    });

  it('uses UTC periods and bounds dashboard filters', () => {
    const period = trafficPeriod(new URLSearchParams('days=7'), 'UTC', Date.UTC(2026, 10, 22, 3));
    expect(new Date(period.start * 1000).toISOString()).toBe('2026-11-16T00:00:00.000Z');
    expect(readTrafficFilters(new URLSearchParams('country=US&channel=paid&source=google'))).toMatchObject({
      country: 'US', channel: 'paid', source: 'google',
    });
    expect(trafficLabel('a?b=c&d=e')).toBe('abcde');
  });

  it('validates IDs before any external script can be loaded', () => {
    expect(parseAdPixels({ meta: '123456789012345', googleAds: 'AW-123456789', ga4: 'G-TEST1234',
      tiktok: 'CTXTEST123456', googleAdsLabel: 'xy_A-1' })).toEqual({
      meta: '123456789012345', googleAds: 'AW-123456789', ga4: 'G-TEST1234',
      tiktok: 'CTXTEST123456', googleAdsLabel: 'xy_A-1',
    });
    expect(parseAdPixels({ meta: '<script>', ga4: 'javascript:' })).toEqual({});
    expect(storedAdPixels('{')).toEqual({});
  });
});
