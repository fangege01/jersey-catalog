import { isProductPath, TRACKING_PATH, trafficLabel } from './events';
import { startPixels } from './pixels.browser';
import { storedAdPixels } from './pixelSettings';

type Consent = 'reject' | 'analytics' | 'all';
const CONSENT_KEY = 'minshop:consent:v1';
const VISITOR_KEY = 'minshop:visitor';
const VISIT_KEY = 'minshop:visit';
const MONTHS = 90 * 86400000;
const SESSION_AGE = 30 * 60000;

type StorageKey = 'localStorage' | 'sessionStorage';
function get(store: StorageKey, key: string) {
  try { return window[store].getItem(key); } catch { return null; }
}
function put(store: StorageKey, key: string, data: string) {
  try { window[store].setItem(key, data); } catch { /* Storage can be unavailable. */ }
}
function erase(store: StorageKey, key: string) {
  try { window[store].removeItem(key); } catch { /* Storage can be unavailable. */ }
}
function read<T>(store: StorageKey, key: string): T | null {
  try { return JSON.parse(get(store, key) ?? 'null') as T | null; } catch { return null; }
}

function landingData(path: string) {
  const current = new URL(location.href);
  let referrer = '';
  try {
    const ref = new URL(document.referrer);
    if (ref.origin !== current.origin) referrer = ref.hostname.toLowerCase().slice(0, 120);
  } catch { /* Direct visit. */ }
  return {
    landing: path,
    source: (current.searchParams.get('utm_source') ?? '').slice(0, 120),
    medium: trafficLabel(current.searchParams.get('utm_medium')),
    campaign: trafficLabel(current.searchParams.get('utm_campaign')),
    content: trafficLabel(current.searchParams.get('utm_content')),
    referrer,
    adClick: ['gclid', 'dclid', 'msclkid', 'ttclid', 'wbraid', 'gbraid'].some((key) => current.searchParams.has(key)),
  };
}

function tracker(path: string, hasConsent: () => boolean) {
  const now = Date.now();
  const visitor = read<{ id: string; started: number }>('localStorage', VISITOR_KEY);
  const known = visitor && now - visitor.started < MONTHS ? visitor : { id: crypto.randomUUID(), started: now };
  put('localStorage', VISITOR_KEY, JSON.stringify(known));
  type Visit = ReturnType<typeof landingData> & { id: string; last: number; visitor: string };
  let visit = read<Visit>('sessionStorage', VISIT_KEY);

  // Only reconsider the entry source once per page. Internal navigation keeps the original session.
  const entry = landingData(path);
  if (visit && ((entry.source && entry.source !== visit.source) ||
      (!entry.source && entry.referrer && entry.referrer !== visit.referrer) ||
      (entry.adClick && !visit.adClick))) visit = null;

  return (event: 'view' | 'whatsapp') => {
    const time = Date.now();
    if (!visit || visit.visitor !== known.id || time - visit.last >= SESSION_AGE) {
      visit = { ...entry, id: crypto.randomUUID(), last: time, visitor: known.id };
    }
    visit.last = time;
    put('sessionStorage', VISIT_KEY, JSON.stringify(visit));
    const { id, last: _last, visitor: _visitor, ...attribution } = visit;
    const body = new Blob([JSON.stringify({
      ...attribution, path, id: crypto.randomUUID(), visitor: known.id, visit: id, event, consent: true,
    })], { type: 'application/json' });
    const send = () => fetch(TRACKING_PATH, { method: 'POST', body, keepalive: true });
    // A lost response may follow a successful insert. Retry with the original ID.
    const retry = () => {
      if (hasConsent()) void send().catch(() => {});
    };
    // On mobile, switching to WhatsApp can suspend a pending fetch.
    // Replay only an outstanding click on pagehide. The server deduplicates by event ID.
    const onHide = () => {
      if (hasConsent()) navigator.sendBeacon?.(TRACKING_PATH, body);
    };
    if (event === 'whatsapp') window.addEventListener('pagehide', onHide, { once: true });
    void send().then(response => {
      if (response.status === 503) retry();
    }, retry).finally(() => window.removeEventListener('pagehide', onHide));
  };
}

const controls = document.querySelector<HTMLElement>('[data-traffic-controls]');
const panel = controls?.querySelector<HTMLElement>('[data-consent-panel]');
const preferences = document.querySelector<HTMLButtonElement>('[data-consent-open]');
const path = controls?.dataset.path;
const privateSignal = navigator.doNotTrack === '1' ||
  (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

if (controls && panel && preferences && path && !privateSignal && typeof crypto.randomUUID === 'function') {
  let saved = read<{ value: Consent; time: number }>('localStorage', CONSENT_KEY);
  if (saved && (Date.now() - saved.time > MONTHS || !['reject', 'analytics', 'all'].includes(saved.value))) saved = null;
  let active: Consent | null = null;
  function activate(choice: Consent) {
    active = choice;
    if (choice === 'reject') return;
    const hasConsent = () => {
      const preference = read<{ value: Consent }>('localStorage', CONSENT_KEY)?.value;
      return active !== 'reject' && preference !== 'reject';
    };
    const send = tracker(path!, hasConsent);
    const clickPixels = startPixels(storedAdPixels(controls?.dataset.pixels), choice === 'all', isProductPath(path!));
    send('view');
    document.addEventListener('click', (event) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!hasConsent() || !link || !(link.hasAttribute('data-whatsapp-inquiry') || /^https:\/\/wa\.me\/\d+/.test(link.href))) return;
      send('whatsapp');
      clickPixels();
    }, { capture: true });
  }

  preferences.hidden = false;
  if (saved) activate(saved.value);
  else panel.hidden = false;

  preferences.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) panel.querySelector<HTMLElement>('button')?.focus();
  });
  for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-consent]')) {
    button.addEventListener('click', () => {
      const value = button.dataset.consent as Consent;
      put('localStorage', CONSENT_KEY, JSON.stringify({ value, time: Date.now() }));
      if (value === 'reject') {
        erase('localStorage', VISITOR_KEY);
        erase('sessionStorage', VISIT_KEY);
      }
      panel.hidden = true;
      if (active !== null && active !== value) {
        if (value === 'reject') active = 'reject';
        location.reload();
      }
      else if (active === null) activate(value);
    });
  }
}
