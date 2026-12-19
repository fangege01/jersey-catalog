import { categoryEnglishName } from './translationCopy';

export const standardCategoryTree = [
  ['国家队', ['阿根廷', '巴西', '法国', '德国', '葡萄牙', '西班牙']],
  ['俱乐部球队', ['曼联', '曼城', '利物浦', '阿森纳', '皇家马德里', '巴塞罗那', '拜仁慕尼黑']],
  ['足球联赛', ['英超联赛', '西甲联赛', '德甲联赛', '意甲联赛', '法甲联赛']],
] as const;

const identity = (name: string) => categoryEnglishName(name).toLowerCase();
const roots = new Set<string>(standardCategoryTree.map(([name]) => identity(name)));
const parents = new Map<string, string>(standardCategoryTree.flatMap(([parent, children]) => children.map(child => [identity(child), parent] as const)));

export function standardCategoryIdentity(name: string) {
  const key = identity(name);
  return roots.has(key) || parents.has(key) ? key : '';
}

export function isSystemRoot(row: {name:string; parent_id?:number|null; slug:string}) {
  return row.parent_id == null && (roots.has(identity(row.name)) ||
    ['national-teams','club-teams','football-leagues'].includes(row.slug));
}

export function categoryParentError(name: string, parent?: string, grandparent?: string) {
  const key = identity(name);
  if (roots.has(key)) return parent === undefined ? null : '国家队、俱乐部球队和足球联赛必须为一级分类。';
  const expected = parents.get(key);
  if (grandparent !== undefined) {
    if (expected === '俱乐部球队' && identity(grandparent) === 'football leagues') return null;
    return expected ? '此标准分类不属于所选层级。' : null;
  }
  if (expected && identity(parent ?? '') !== identity(expected)) return `此分类必须归入「${expected}」。`;
  return null;
}
