import { aboutLink } from './aboutLayout';

export const factoryClosingKey = 'factory_closing_cta';
export const factoryClosingDefaults = {
  enabled: true,
  title: 'Looking for a Reliable Jersey Supply Partner?',
  subtitle: "Tell us your product requirements, order quantities and destination. Let's discuss a suitable supply solution for your business.",
  quoteLabel: 'Request a Quote',
  quoteLink: '/contact#contact-inquiry',
  whatsappEnabled: true,
  whatsappLabel: 'WhatsApp Us',
  whatsappLink: '',
};
export const factoryClosingText = {
  title: { label: '英文主标题', max: 120 },
  subtitle: { label: '英文副标题', max: 600 },
  quoteLabel: { label: '英文主按钮文字', max: 80 },
  whatsappLabel: { label: '英文 WhatsApp 按钮文字', max: 80 },
} as const;
type CopyKey = keyof typeof factoryClosingText;
const copyKeys = Object.keys(factoryClosingText) as CopyKey[];

function validText(key: CopyKey, input: unknown) {
  const value = typeof input === 'string' ? input.trim() : '';
  return value.length && value.length <= factoryClosingText[key].max ? value : null;
}

function whatsappLink(input: unknown) {
  const link = aboutLink(input);
  if (!link) return link;
  if (!link.startsWith('https://')) return null;
  const url = new URL(link);
  if (url.port) return null;
  if (url.hostname === 'wa.me' && /^\/\d{7,15}\/?$/.test(url.pathname)) return link;
  if (url.hostname === 'api.whatsapp.com' && url.pathname === '/send' && /^\d{7,15}$/.test(url.searchParams.get('phone') ?? '')) return link;
  return null;
}

export function readFactoryClosing(raw?: string | null) {
  let value: Partial<typeof factoryClosingDefaults> = {};
  try { value = JSON.parse(raw ?? '{}') ?? {}; } catch { /* Use defaults. */ }
  const result = {
    ...factoryClosingDefaults,
    enabled: value.enabled !== false,
    whatsappEnabled: value.whatsappEnabled !== false,
    quoteLink: aboutLink(value.quoteLink) || factoryClosingDefaults.quoteLink,
    whatsappLink: whatsappLink(value.whatsappLink) ?? '',
  };
  for (const key of copyKeys) result[key] = validText(key, value[key]) ?? factoryClosingDefaults[key];
  return result;
}

export function factoryClosingFromForm(form: FormData) {
  const quote = aboutLink(form.get('quoteLink'));
  const whatsapp = whatsappLink(form.get('whatsappLink'));
  if (!quote || whatsapp === null) return null;
  const result = {
    ...factoryClosingDefaults, enabled: form.get('enabled') === '1', quoteLink: quote,
    whatsappEnabled: form.get('whatsappEnabled') === '1', whatsappLink: whatsapp,
  };
  for (const key of copyKeys) {
    const value = validText(key, form.get(key));
    if (!value) return null;
    result[key] = value;
  }
  return result;
}
