import { slugify } from '../products/slug';

const names = new Map([
  ['国家队', 'National Teams'], ['足球国家队', 'National Teams'], ['阿根廷', 'Argentina'],
  ['俱乐部球队', 'Club Teams'], ['足球俱乐部', 'Club Teams'], ['俱乐部', 'Club Teams'], ['足球联赛', 'Football Leagues'],
  ['巴西', 'Brazil'], ['法国', 'France'], ['德国', 'Germany'], ['葡萄牙', 'Portugal'],
  ['西班牙', 'Spain'], ['英格兰', 'England'], ['英超', 'Premier League'], ['英超联赛', 'Premier League'],
  ['西甲', 'La Liga'], ['西甲联赛', 'La Liga'], ['德甲', 'Bundesliga'], ['德甲联赛', 'Bundesliga'],
  ['意甲', 'Serie A'], ['意甲联赛', 'Serie A'], ['法甲', 'Ligue 1'], ['法甲联赛', 'Ligue 1'],
  ['曼联', 'Manchester United'], ['曼彻斯特联', 'Manchester United'], ['曼城', 'Manchester City'],
  ['皇家马德里', 'Real Madrid'], ['皇马', 'Real Madrid'], ['巴塞罗那', 'Barcelona'],
  ['拜仁慕尼黑', 'Bayern Munich'], ['利物浦', 'Liverpool'], ['阿森纳', 'Arsenal'], ['切尔西', 'Chelsea'],
  ['马德里竞技', 'Atlético Madrid'], ['复古球衣', 'Retro Jerseys'], ['训练服', 'Training Wear'],
]);

export const categoryDraftPrefix = 'category-draft-';
const han = /\p{Script=Han}/u;
export const containsChinese = (value: string) => han.test(value);
export const englishCategoryText = (value?: string | null) => value?.trim() && !han.test(value) ? value : '';
export const categoryEnglishName = (value: string) => names.get(value.normalize('NFKC').trim()) ?? englishCategoryText(value);

export function categorySlugCandidate(value: string) {
  const slug = slugify(value.normalize('NFKD').replace(/\p{M}/gu, ''), '');
  return validManualCategorySlug(slug) ? slug : '';
}

export function validManualCategorySlug(slug: string) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug) && slug.length <= 110 &&
    !/^(?:category|null|undefined)$/u.test(slug) && !slug.startsWith(categoryDraftPrefix);
}

export const translationLabels = {
  pending: '待翻译', running: '正在翻译', done: '翻译完成', stale: '待更新', failed: '翻译失败',
} as const;
export type TranslationStatus = keyof typeof translationLabels;
