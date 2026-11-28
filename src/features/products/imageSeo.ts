export const imageAliasPattern = /^seo\/(pimg_[a-z0-9]+)\/[a-f0-9]{20}\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:avif|gif|jpe?g|png|webp)$/u;

export function productImageAlt(value: FormDataEntryValue | null): { alt: string } | { error: string } {
  if (value === null) return { alt: '' };
  if (typeof value !== 'string' || value.length > 1000 || value.includes('\0')) {
    return { error: '请输入有效的图片 ALT，最多 1000 个字符。' };
  }
  return { alt: value.replace(/\r\n/g, '\n') };
}

export const productImageFilenameFromKey = (key: string) => key.split('/').at(-1) ?? '';

export function imageAliasPath(alias: string): string {
  return '/images/' + alias;
}
