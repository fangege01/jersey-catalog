import { confirmAdminDeletion, notifyAdmin } from '../admin/notifications.browser';
import { maxPackageBytes } from './packageZip';

type Suggestion = { root: string; child: string; label: string };
type PackagePreview = {
  name: string; description: string; checksum: string; amounts: (number | null)[];
  tiers: { min: number; max: number | null; original: string }[];
  productType: string; productTypeNeedsReview: boolean;
  mappingRequired: boolean; missingCategory: boolean; suggestion: Suggestion | null; score: number;
};
type Entry = {
  file?: File;
  key: string;
  row: HTMLElement;
  checkbox: HTMLInputElement;
  preview?: PackagePreview;
};
type ConfirmOptions = {
  checksum: string; amounts: string[]; map: boolean; category: boolean; categoryChoice?: Suggestion;
};

const batchSize = 10;
const queueLimit = 50;
const input = (entry: Entry, name: string) => entry.row.querySelector<HTMLInputElement>('[name=' + name + ']')!;
const fields = (entry: Entry) => entry.row.querySelector<HTMLDetailsElement>('[data-package-preview]')!;
const note = (entry: Entry, message: string) => { entry.row.querySelector('[data-package-row-status]')!.textContent = message; };
const prices = (entry: Entry) => [...entry.row.querySelectorAll<HTMLInputElement>('input[type=number]')];
const errorMessage = (error: unknown) => error instanceof Error ? error.message : '资料包处理失败，请重试。';

async function sendPackage(file: File, options?: ConfirmOptions) {
  const response = await fetch('/api/admin/product-package?mode=' + (options ? 'confirm' : 'preview'), {
    method: 'POST', body: file,
    headers: {
      'Content-Type': 'application/zip', 'x-fxf-filename': encodeURIComponent(file.name),
      ...(options && { 'x-fxf-confirm': JSON.stringify(options) }),
    },
  });
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('资料包请求失败，请确认后台仍处于登录状态。');
  const result = await response.json() as PackagePreview & Record<string, unknown> & { error?: string; href?: string };
  if (!response.ok) throw new Error(result.error ?? '资料包处理失败，请重试。');
  return result;
}

function categoryConfirmation(entry: Entry) {
  const category = input(entry, 'category');
  category.required = !!entry.preview?.missingCategory && !input(entry, 'suggested').checked;
  category.closest('label')!.hidden = !category.required;
}

function showPreview(entry: Entry, result: Awaited<ReturnType<typeof sendPackage>>) {
  entry.preview = result;
  const form = fields(entry);
  const output = form.querySelector<HTMLElement>('[data-package-fields]')!;
  output.replaceChildren();
  for (const row of (output.dataset.items ?? '').split(',')) {
    const [key, label] = row.split(':');
    const group = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = label;
    term.className = 'font-semibold';
    const detail = document.createElement('dd');
    detail.textContent = String(result[key] ?? '');
    detail.className = 'break-words';
    group.appendChild(term);
    group.appendChild(detail);
    output.appendChild(group);
  }
  form.querySelector('[data-package-description]')!.textContent = result.description;
  form.querySelector('[data-package-original]')!.textContent = '原始报价 · ' + result.tiers.map(tier =>
    (tier.max === null ? tier.min + '+' : tier.min + '–' + tier.max) + ' 件 ' + tier.original).join(' / ');
  prices(entry).forEach((input, index) => {
    const amount = result.amounts[index];
    input.value = amount == null ? '' : String(amount / 100);
  });
  const map = input(entry, 'map');
  map.required = result.mappingRequired;
  map.closest('label')!.hidden = !map.required;
  const suggested = input(entry, 'suggested');
  suggested.checked = !!result.suggestion;
  const recommendation = suggested.closest('label')!;
  recommendation.hidden = !result.suggestion;
  recommendation.querySelector('strong')!.textContent = result.suggestion?.label ?? '';
  categoryConfirmation(entry);
  form.hidden = false;
  note(entry, '待确认 · ' + result.name + ' · 四档 USD：' + result.amounts.map(amount => amount == null ? '留空' : amount / 100).join(' / ') +
    (result.score < 90 ? ' · SEO 评分低于 90' : '') + (result.mappingRequired ? ' · 需核对数量区间' : '') +
    (result.productTypeNeedsReview ? ' · 商品类型未收录：' + result.productType + '，请在草稿中人工核对' : ''));
}

function confirmOptions(entry: Entry): ConfirmOptions | undefined {
  const preview = entry.preview;
  if (!preview) return;
  const invalid = [...entry.row.querySelectorAll<HTMLInputElement>('[data-package-preview] input')].find(control => !control.checkValidity());
  if (invalid) {
    fields(entry).open = true;
    invalid.reportValidity();
    return;
  }
  return {
    checksum: preview.checksum, amounts: prices(entry).map(control => control.value),
    map: input(entry, 'map').checked, category: input(entry, 'category').checked,
    categoryChoice: input(entry, 'suggested').checked ? preview.suggestion ?? undefined : undefined,
  };
}

export function connectProductPackageQueue(panel: HTMLElement) {
  const upload = panel.querySelector<HTMLInputElement>('input[type=file]')!;
  const display = panel.querySelector<HTMLElement>('[data-package-status]')!;
  const queue = panel.querySelector<HTMLElement>('[data-package-queue]')!;
  const template = panel.querySelector<HTMLTemplateElement>('[data-package-row]')!;
  const toggle = panel.querySelector<HTMLInputElement>('[data-package-select-all]')!;
  const analyze = panel.querySelector<HTMLButtonElement>('[data-package-analyze]')!;
  const create = panel.querySelector<HTMLButtonElement>('[data-package-create-selected]')!;
  const entries: Entry[] = [];
  let busy = false;

  const selected = () => entries.filter(entry => entry.file && entry.checkbox.checked);
  function updateControls() {
    const open = entries.filter(entry => entry.file);
    const checked = selected();
    upload.disabled = busy;
    toggle.closest<HTMLElement>('[data-package-toolbar]')!.hidden = open.length === 0;
    toggle.checked = open.length > 0 && checked.length === open.length;
    toggle.indeterminate = checked.length > 0 && checked.length < open.length;
    toggle.disabled = busy;
    panel.querySelector('[data-package-selected]')!.textContent = '已选 ' + checked.length + ' / ' + open.length;
    analyze.disabled = busy || !checked.some(entry => !entry.preview);
    create.hidden = !open.some(entry => entry.preview);
    create.disabled = busy || !checked.some(entry => entry.preview);
    for (const entry of entries) {
      entry.checkbox.disabled = busy || !entry.file;
      for (const button of entry.row.querySelectorAll<HTMLButtonElement>('button')) button.disabled = busy;
    }
  }

  async function run(items: { entry: Entry; options?: ConfirmOptions }[], creating: boolean) {
    busy = true;
    updateControls();
    items.forEach(({entry}) => note(entry, creating ? '排队创建草稿' : '排队解析'));
    let complete = 0;
    try {
      for (const [index, {entry, options}] of items.entries()) {
        display.textContent = (creating ? '创建草稿 ' : '解析资料包 ') + (index + 1) + ' / ' + items.length;
        note(entry, creating ? '正在创建商品草稿…' : '正在解析…');
        try {
          const result = await sendPackage(entry.file!, options);
          if (!creating) {
            showPreview(entry, result);
            if (items.length === 1) fields(entry).open = true;
          } else {
            const link = entry.row.querySelector<HTMLAnchorElement>('[data-package-result]')!;
            if (!result.href?.startsWith('/admin/imports?')) throw new Error('创建结果异常，请查看最近处理记录后重试。');
            link.href = result.href;
            link.hidden = false;
            fields(entry).hidden = true;
            entry.file = undefined;
            entry.checkbox.checked = false;
            note(entry, '草稿已创建 · ' + (entry.preview?.name ?? ''));
            panel.querySelector<HTMLElement>('[data-package-history]')!.hidden = false;
          }
          complete++;
        } catch (error) {
          note(entry, (creating ? '创建失败 · ' : '解析失败 · ') + errorMessage(error));
          if (items.length === 1) notifyAdmin('error', errorMessage(error));
        }
      }
      const message = (creating ? '已创建草稿 ' : '已解析 ') + complete + ' 个，失败 ' + (items.length - complete) + ' 个。';
      display.textContent = message;
      if (complete || items.length > 1) notifyAdmin(complete === items.length ? 'success' : 'warning', message);
    } finally {
      busy = false;
      updateControls();
    }
  }

  function addFiles(files: FileList) {
    if (busy) return;
    let added = 0;
    let skipped = 0;
    for (const file of files) {
      const key = JSON.stringify([file.name, file.size, file.lastModified]);
      if (!/\.zip$/iu.test(file.name) || !file.size || file.size > maxPackageBytes ||
          entries.some(entry => entry.key === key) || entries.length >= queueLimit) {
        skipped++;
        continue;
      }
      const row = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      const checkbox = row.querySelector<HTMLInputElement>('[data-package-select]')!;
      const entry = { file, key, row, checkbox };
      row.querySelector('[data-package-name]')!.textContent = file.name;
      checkbox.checked = true;
      checkbox.addEventListener('change', updateControls);
      input(entry, 'suggested').addEventListener('change', () => categoryConfirmation(entry));
      row.querySelector('[data-package-remove]')!.addEventListener('click', () => {
        row.remove();
        entries.splice(entries.indexOf(entry), 1);
        updateControls();
      });
      row.querySelector('[data-package-confirm]')!.addEventListener('click', () => {
        if (busy || !entry.file) return;
        const options = confirmOptions(entry);
        if (options) void run([{ entry, options }], true);
      });
      note(entry, '待解析');
      entries.push(entry);
      queue.appendChild(row);
      added++;
    }
    display.textContent = '已加入 ' + added + ' 个。' +
      (skipped ? '已跳过 ' + skipped + ' 个重复、空文件、超限或非 ZIP 文件。列表最多保留 50 条。' : '');
    if (skipped) notifyAdmin('warning', display.textContent);
    updateControls();
  }

  upload.addEventListener('change', () => {
    if (upload.files) addFiles(upload.files);
    upload.value = '';
  });
  const drop = panel.querySelector<HTMLElement>('[data-package-drop]')!;
  drop.addEventListener('dragover', event => event.preventDefault());
  drop.addEventListener('drop', (event: DragEvent) => {
    event.preventDefault();
    if (event.dataTransfer?.files) addFiles(event.dataTransfer.files);
  });
  toggle.addEventListener('change', () => {
    for (const entry of entries) if (entry.file) entry.checkbox.checked = toggle.checked;
    updateControls();
  });
  analyze.addEventListener('click', () => {
    const batch = selected().filter(entry => !entry.preview).slice(0, batchSize);
    if (!busy && batch.length) void run(batch.map(entry => ({ entry })), false);
  });
  create.addEventListener('click', async () => {
    const batch = selected().filter(entry => entry.preview).slice(0, batchSize);
    if (busy || !batch.length) return;
    const items = [];
    for (const entry of batch) {
      const options = confirmOptions(entry);
      if (!options) return;
      items.push({ entry, options });
    }
    busy = true;
    updateControls();
    let approved = false;
    try {
      approved = await confirmAdminDeletion(
        '确认按每个资料包已核对的价格和分类创建这 ' + items.length + ' 件商品草稿？',
        { title: '确认批量创建草稿', action: '创建待发布商品' },
      );
    } finally {
      busy = false;
      updateControls();
    }
    if (approved) await run(items, true);
  });
  window.addEventListener('beforeunload', event => {
    if (entries.some(entry => entry.file)) event.preventDefault();
  });
}
