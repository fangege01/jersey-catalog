import { env } from 'cloudflare:workers';
import { getSetting, setSetting } from '../settings/db';
import { getSecret, setSecret, vaultReady } from '../secrets/store';
import { sourceHosts } from './source';

export interface WorkflowSettings {
  baseUrl: string;
  textModel: string;
  visionModel: string;
  hosts: string[];
  imageHosts: string[];
  banned: string[];
  version?: string;
  policies: Record<PolicyKey, string>;
  referenceAdjustment: number | null;
  test?: { at: string; text: string; vision: string };
}
export const policies = [
  ['wholesale','批发价格政策'],['discounts','批量优惠政策'],['customization','定制与费用'],
  ['shipping','运输方式'],['ddp','DDP 适用范围'],['whatsapp','WhatsApp 国际号码'],
] as const;
export type PolicyKey = typeof policies[number][0];
const defaults: WorkflowSettings = {
  baseUrl: 'https://api.deepseek.com',
  textModel: 'deepseek-flash',
  visionModel: 'deepseek-flash',
  hosts: [],
  imageHosts: [],
  banned: [],
  policies: {wholesale:'',discounts:'',customization:'',shipping:'',ddp:'',whatsapp:''},
  referenceAdjustment: null,
};

export async function workflowSettings(): Promise<WorkflowSettings> {
  const raw = await getSetting(env.DB, 'ai_product_workflow');
  return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
}

export async function updateWorkflowSettings(form: FormData) {
  const baseUrl = String(form.get('base') ?? '').trim().replace(/\/+$/, '');
  if (baseUrl !== defaults.baseUrl) throw new Error('DeepSeek API 地址必须使用 https://api.deepseek.com。');
  const textModel = String(form.get('text_model') ?? '').trim();
  const visionModel = String(form.get('vision_model') ?? '').trim();
  if (!/^[a-z][a-z0-9._-]{1,79}$/i.test(textModel) || !/^[a-z][a-z0-9._-]{1,79}$/i.test(visionModel)) {
    throw new Error('请分别填写有效的文字和视觉 Model ID。');
  }
  const hosts = sourceHosts(String(form.get('hosts') ?? ''));
  const imageHosts = sourceHosts(String(form.get('image_hosts') ?? ''));
  const banned = String(form.get('banned') ?? '').split(/\r?\n/u).map(text => text.trim()).filter(Boolean);
  if (banned.length > 50 || banned.some(text => text.length > 120)) throw new Error('禁用表达最多 50 条，每条最多 120 字符。');
  const textKey = String(form.get('text_key') ?? '').trim();
  const visionKey = String(form.get('vision_key') ?? '').trim();
  const business = Object.fromEntries(policies.map(([key])=>[key,String(form.get(key)??'').trim()])) as WorkflowSettings['policies'];
  if(Object.values(business).some(value=>value.length>1200) || (business.whatsapp && !/^\+?[1-9]\d{7,14}$/u.test(business.whatsapp))) {
    throw new Error('商业政策每项最多 1200 字符，WhatsApp 号码须为完整国际号码。');
  }
  const adjustment = String(form.get('reference_adjustment')??'').trim();
  if(adjustment && !/^\d{1,3}(?:\.\d{1,2})?$/u.test(adjustment)) throw new Error('请输入有效的每件美元差额。');
  const referenceAdjustment = adjustment ? Math.round(Number(adjustment)*100) : null;
  if ([textKey, visionKey].some(value => value && !/^[!-~]{12,256}$/u.test(value))) {
    throw new Error('API Key 格式无效。');
  }
  if ((textKey || visionKey) && !vaultReady()) {
    throw new Error('请先在 Worker Secrets 配置 SECRETS_KEK，再保存 API Key。');
  }
  if (textKey) await setSecret(env.DB, 'deepseek_product_key', textKey);
  if (vaultReady()) await setSecret(env.DB, 'deepseek_vision_key', visionKey || null);
  await setSetting(env.DB, 'ai_product_workflow', JSON.stringify({
    baseUrl, textModel, visionModel, hosts, imageHosts, banned, policies:business, referenceAdjustment, version:crypto.randomUUID(),
  }));
}

export async function saveModelTests(settings: WorkflowSettings, test: NonNullable<WorkflowSettings['test']>) {
  const raw = await getSetting(env.DB, 'ai_product_workflow');
  if(!raw || (JSON.parse(raw) as WorkflowSettings).version!==settings.version) return false;
  const result=await env.DB.prepare("UPDATE settings SET value=?,updated_at=datetime('now') WHERE key='ai_product_workflow' AND value IS ?")
    .bind(JSON.stringify({...settings,test}),raw).run();
  return result.meta.changes===1;
}

export async function modelKeys() {
  const [text, vision] = await Promise.all([
    getSecret(env.DB, 'deepseek_product_key'),
    getSecret(env.DB, 'deepseek_vision_key'),
  ]);
  return { text, vision: vision ?? text };
}

export async function rotateModelKeys() {
  for(const name of ['deepseek_product_key','deepseek_vision_key'] as const){
    const stored=await getSetting(env.DB,`enc:${name}`);
    if(!stored) continue;
    const value=await getSecret(env.DB,name);
    if(!value) throw new Error('无法读取已存密钥，请临时配置原加密密钥后再轮换。');
    await setSecret(env.DB,name,value);
  }
}
