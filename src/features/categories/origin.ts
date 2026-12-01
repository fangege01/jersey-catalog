import { publicOrigin } from '../http/origin';

export function categoryOrigin(requestOrigin: string, configuredOrigin?: string) {
  const origin = publicOrigin(requestOrigin, configuredOrigin);
  return origin === 'https://jersey-catalog.fxf-1f7.workers.dev' ? 'https://www.fxfsource.com' : origin;
}
