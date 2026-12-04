const photos = import.meta.glob<string>('./audience-images/*.webp', { eager: true, query: '?url', import: 'default' });

export function defaultAudienceImage(id: string): string | undefined {
  return photos['./audience-images/' + id + '.webp'];
}
