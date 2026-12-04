export const factoryAudienceKey = 'factory_audience';

// Keep the usage query and deletion guard on the same validated JSON source.
export const audienceMediaRows = `FROM settings s
  JOIN json_each(CASE WHEN json_valid(s.value) THEN s.value ELSE '{}' END, '$.cards') card
  ON s.key = '${factoryAudienceKey}'`;

export function audienceCardField(field: 'mediaId' | 'id' | 'title' | 'alt') {
  return `json_extract(CASE WHEN card.type='object' THEN card.value ELSE '{}' END, '$.${field}')`;
}
