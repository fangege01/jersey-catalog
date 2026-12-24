// Legacy home settings use question1/answer1 through question3/answer3.
// Keep pairs keyed independently of their display position, including during English sync.
export const faqLimit = 100;
export const faqField = /^(?:question|answer)[1-9]\d{0,8}$/;
export function faqIds(copy: Record<string, unknown>) {
  if (typeof copy.faqOrder !== 'string') return ['1', '2', '3'];
  return [...new Set(copy.faqOrder.split(',').filter(id => /^[1-9]\d{0,8}$/.test(id)))].slice(0, faqLimit);
}

export function faqFields(copy: Record<string, unknown>) {
  return Object.fromEntries(faqIds(copy).flatMap(id => [
    ['question' + id, 120], ['answer' + id, 600],
  ] as const));
}

export function parseFaq(form: FormData, previous: Record<string, string>) {
  const ids = form.getAll('faqId');
  const questions = form.getAll('faqQuestion');
  const answers = form.getAll('faqAnswer');
  const existing = faqIds(previous);
  const order: string[] = [];
  let next = Math.max(3, ...existing.map(Number)) + 1;
  const fields: Record<string, string> = {};
  if (ids.length > faqLimit || questions.length !== ids.length || answers.length !== ids.length ||
      form.get('faqBaseline') !== existing.join(',')) return { error: '列表已变化或数据不完整，请刷新后重试。' };
  for (let i = 0; i < ids.length; i++) {
    const key = ids[i], q = questions[i], a = answers[i];
    if (typeof key !== 'string' || typeof q !== 'string' || typeof a !== 'string' ||
        (key !== 'new' && !existing.includes(key)) || order.includes(key)) return { error: '常见问题编号无效，请刷新后重试。' };
    if (!q.trim() || !a.trim() || q.trim().length > 120 || a.trim().length > 600)
      return { error: '请完整填写第 ' + (i + 1) + ' 组问答。问题最多 120 字符，回答最多 600 字符。' };
    const id = key === 'new' ? String(next++) : key;
    order.push(id);
    fields['question' + id] = q.trim();
    fields['answer' + id] = a.trim();
  }
  return { fields, order: order.join(',') };
}

export function pruneFaq(copy: Record<string, unknown>, order: string | undefined) {
  if (order === undefined) return copy;
  const keep = faqFields({ faqOrder: order });
  for (const key of Object.keys(copy)) if (faqField.test(key) && !Object.hasOwn(keep, key)) delete copy[key];
  return { ...copy, faqOrder: order };
}
