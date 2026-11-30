import { queryHref, requestedPage } from '../../pagination';
import { mediaCategoryId } from './categories';
import { readMediaFilters } from './db';

export function mediaLibraryReturn(form: FormData, status: { error?: string; success?: string; warning?: string } = {}): string {
  const rawCategory = form.get('filter_category');
  const category = rawCategory === 'uncategorized' ? rawCategory : mediaCategoryId(rawCategory);
  const page = requestedPage(new URLSearchParams({ page: String(form.get('page') ?? '') }));
  const {recent,...filters} = readMediaFilters({ get: key => {
    const value = form.get('filter_' + key);
    return typeof value === 'string' ? value : null;
  } });
  return queryHref('/admin/media', { category, ...filters, recent: recent ? '1' : undefined, page: page > 1 ? page : undefined, ...status });
}
