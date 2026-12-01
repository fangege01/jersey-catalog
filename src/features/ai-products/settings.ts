import { env } from 'cloudflare:workers';
import { getSetting, setSetting } from '../settings/db';
import { getSecret, setSecret, vaultReady } from '../secrets/store';
import { sourceHosts } from './source';

export interface WorkflowSettings {
  baseUrl: string;
  model: string;
  hosts: string[];
  imageHosts: string[];
  banned: string[];
  version?: string;
  policies: Record<PolicyKey, string>;
  referenceAdjustment: number | null;
  draftWholesaleUsd?: [number, number, number, number];
  test?: { at: string; text: string; vision: string };
}
export const policies = [
  ['wholesale','批发价格政策'],['discounts','批量优惠政策'],['customization','定制与费用'],
  ['shipping','运输方式'],['ddp','DDP 适用范围'],['whatsapp','WhatsApp 国际号码'],
] as const;
export type PolicyKey = typeof policies[number][0];
const defaults: WorkflowSettings = {
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  hosts: [],
  imageHosts: [],
  banned: [],
  policies: {wholesale:'',discounts:'',customization:'',shipping:'',ddp:'',whatsapp:''},
  referenceAdjustment: null,
};

export const defaultDraftWholesaleUsd = [1400, 1200, 1000, 900] as const;

function validDraftWholesale(value: unknown): value is [number, number, number, number] {
  return Array.isArray(value) && value.length === 4 && value.every((price, i) => Number.isSafeInteger(price) && price > 0 && (i === 0 || price <= value[i - 1]));
}

export async function workflowSettings(): Promise<WorkflowSettings> {
  const raw = await getSetting(env.DB, 'ai_product_workflow');
  if(!raw) return defaults;
  const stored=JSON.parse(raw) as Partial<WorkflowSettings> & { textModel?:string };
  return {
    baseUrl:stored.baseUrl??defaults.baseUrl, model:stored.model??stored.textModel??defaults.model,
    hosts:stored.hosts??[], imageHosts:stored.imageHosts??[], banned:stored.banned??[],
    version:stored.version, policies:{...defaults.policies,...stored.policies},
    referenceAdjustment:stored.referenceAdjustment??null, test:stored.model?stored.test:undefined,
    draftWholesaleUsd:validDraftWholesale(stored.draftWholesaleUsd) ? stored.draftWholesaleUsd : undefined,
  };
}

export async function updateWorkflowSettings(form: FormData) {
  const baseUrl = String(form.get('base') ?? '').trim().replace(/\/+$/, '');
  if (baseUrl !== defaults.baseUrl) throw new Error('DeepSeek API 地址必须使用 https://api.deepseek.com。');
  const model = String(form.get('model') ?? '').trim();
  if (!/^[a-z][a-z0-9._-]{1,79}$/i.test(model)) {
    throw new Error('请填写支持文字和图片输入的有效 Model ID。');
  }
  const hosts = sourceHosts(String(form.get('hosts') ?? ''));
  const imageHosts = sourceHosts(String(form.get('image_hosts') ?? ''));
  const banned = String(form.get('banned') ?? '').split(/\r?\n/u).map(text => text.trim()).filter(Boolean);
  if (banned.length > 50 || banned.some(text => text.length > 120)) throw new Error('禁用表达最多 50 条，每条最多 120 字符。');
  const textKey = String(form.get('text_key') ?? '').trim();
  const business = Object.fromEntries(policies.map(([key])=>[key,String(form.get(key)??'').trim()])) as WorkflowSettings['policies'];
  if(Object.values(business).some(value=>value.length>1200) || (business.whatsapp && !/^\+?[1-9]\d{7,14}$/u.test(business.whatsapp))) {
    throw new Error('商业政策每项最多 1200 字符，WhatsApp 号码须为完整国际号码。');
  }
  const adjustment = String(form.get('reference_adjustment')??'').trim();
  if(adjustment && !/^\d{1,3}(?:\.\d{1,2})?$/u.test(adjustment)) throw new Error('请输入有效的每件美元差额。');
  const referenceAdjustment = adjustment ? Math.round(Number(adjustment)*100) : null;
  const inputs = [0, 1, 2, 3].map(i => String(form.get(`draft_wholesale_${i}`) ?? '').trim());
  const quote = inputs.some(Boolean) ? inputs.map(value => /^\d{1,6}(?:\.\d{1,2})?$/u.test(value) ? Math.round(Number(value) * 100) : 0)
    : form.has('draft_wholesale_0') ? undefined : (await workflowSettings()).draftWholesaleUsd;
  if (quote && !validDraftWholesale(quote)) throw new Error('请填写有效的四档 USD 草稿报价，下一档不能高于上一档。');
  if (textKey && !/^[!-~]{12,256}$/u.test(textKey)) {
    throw new Error('API Key 格式无效。');
  }
  if (textKey && !vaultReady()) {
    throw new Error('请先在 Worker Secrets 配置 SECRETS_KEK，再保存 API Key。');
  }
  if (textKey) await setSecret(env.DB, 'deepseek_product_key', textKey);
  await setSetting(env.DB, 'ai_product_workflow', JSON.stringify({
    baseUrl, model, hosts, imageHosts, banned, policies:business, referenceAdjustment, draftWholesaleUsd:quote, version:crypto.randomUUID(),
  }));
}

export async function saveModelTests(settings: WorkflowSettings, test: NonNullable<WorkflowSettings['test']>) {
  const raw = await getSetting(env.DB, 'ai_product_workflow');
  if(!raw || (JSON.parse(raw) as WorkflowSettings).version!==settings.version) return false;
  const result=await env.DB.prepare("UPDATE settings SET value=?,updated_at=datetime('now') WHERE key='ai_product_workflow' AND value IS ?")
    .bind(JSON.stringify({...settings,test}),raw).run();
  return result.meta.changes===1;
}

export function modelKey() {
  return getSecret(env.DB,'deepseek_product_key');
}

export async function rotateModelKeys() {
  const value=await modelKey();
  if(!value) throw new Error('无法读取已存密钥，请配置原加密密钥后再轮换。');
  await setSecret(env.DB,'deepseek_product_key',value);
}
