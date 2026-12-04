export interface ContentEditorGroup {
  id: string;
  title: string;
  pattern?: RegExp;
  order?: readonly string[];
  links?: readonly { href: string; label: string }[];
}

export const globalGroups: ContentEditorGroup[] = [
  { id: 'header-copy', title: '页眉与主菜单', pattern: /^nav/, links: [{ href: '/admin/settings', label: '修改站点名称和 Logo' }] },
  { id: 'footer-copy', title: '页脚', pattern: /^footer$/, links: [{ href: '/admin/navigation#footer-content', label: '管理页脚栏目、链接和联系方式' }] },
];

export const homeGroups: ContentEditorGroup[] = [
  { id: 'hero-copy', title: '首屏与询价按钮', pattern: /^(eyebrow|hero|browseCta|quoteCta)|^(retail|wholesale|team|custom)Title$/,
    order: ['eyebrow', 'heroTitle', 'heroAccent', 'heroIntro', 'browseCta', 'quoteCta', 'retailTitle', 'teamTitle', 'wholesaleTitle', 'customTitle', 'heroAlt'] },
  { id: 'listing-copy', title: '精选球衣', pattern: /^(featured|emptyFeatured)/, links: [{ href: '/admin/products', label: '管理上架商品' }] },
  { id: 'category-copy', title: '按分类浏览', pattern: /^category/, links: [{ href: '/admin/categories', label: '管理商品分类' }] },
  { id: 'service-copy', title: '采购入口标题区', pattern: /^options/ },
  { id: 'retail-order-copy', title: '采购入口 · 个人买家', pattern: /^retail(Label|CardTitle|Text|Button)$/ },
  { id: 'wholesale-order-copy', title: '采购入口 · 企业买家', pattern: /^wholesale(Label|CardTitle|Text|Button)$/ },
  { id: 'team-needs-copy', title: '球队采购与定制 · 左侧需求', pattern: /^teamTag/ },
  { id: 'team-callout-copy', title: '球队采购与定制 · 右侧文案', pattern: /^teamCallout/ },
  { id: 'supply-copy', title: '首页供应与质量 · 标题与详情链接', pattern: /^supply/ },
  { id: 'process-copy', title: '订购流程', pattern: /^(process|step)/ },
  { id: 'customer-cases', title: '客户案例', links: [{ href: '/admin/showcase?section=cases', label: '编辑案例图片、文案和顺序' }] },
  { id: 'customer-testimonials', title: '客户好评', links: [{ href: '/admin/testimonials', label: '编辑评价、图片和显示设置' }] },
  { id: 'faq-copy', title: '常见问题', pattern: /^(faq|question|answer)/ },
  { id: 'bottom-inquiry', title: '底部询盘设置', pattern: /^closing/ },
  { id: 'page-seo', title: '首页 SEO', pattern: /^seo/ },
];

export const productGroups: ContentEditorGroup[] = [
  { id: 'catalog-hero', title: '产品目录首屏', pattern: /^(title|intro)$/ },
  { id: 'catalog-categories', title: '商品分类入口', pattern: /^allLabel$/, links: [{ href: '/admin/categories', label: '管理商品分类' }] },
  { id: 'catalog-results', title: '商品列表', pattern: /^emptyText$/, links: [{ href: '/admin/products', label: '管理商品和图片' }] },
  { id: 'catalog-seo', title: '产品目录 SEO', pattern: /^seo/ },
];

export const aboutBlockGroups = {
  banner: { id: 'about-banner-copy', title: '顶部品牌 Banner', pattern: /^(title|bannerIntro|bannerCta)$/ },
  company: { id: 'about-company-copy', title: '公司介绍', pattern: /^(kicker|companyTitle|intro|body|imageAlt)$/ },
  highlights: { id: 'about-highlights-copy', title: '企业实力', pattern: /^highlight/ },
  factory: { id: 'about-showcase-copy', title: '工厂与定制展示', pattern: /^showcase/,
    links: [{ href: '/admin/showcase?section=factory', label: '编辑展示图片、双语文案、排序和图文方向' }] },
  audience: { id: 'about-audience-copy', title: '客户类型', pattern: /^(panelTitle|audienceKicker|audienceIntro|point[123](Title|Text))$/ },
  partnership: { id: 'about-partnership-copy', title: '合作优势', pattern: /^partnership/ },
  closing: { id: 'about-closing-copy', title: '底部采购询价', pattern: /^(closingTitle|closingIntro|cta|productsCta)$/ },
} satisfies Record<string, ContentEditorGroup>;

export const aboutSeoGroup: ContentEditorGroup = { id: 'about-seo-copy', title: '关于我们 SEO', pattern: /^seo/ };

export const contactGroups: ContentEditorGroup[] = [
  { id: 'contact-hero', title: '联系页首屏', pattern: /^(title|kicker|intro)$/, order: ['kicker', 'title', 'intro'] },
  { id: 'contact-form', title: '询盘表单', pattern: /^(form|field|messagePlaceholder|chooseOption)/,
    order: ['formTitle', 'fieldName', 'fieldCompany', 'fieldEmail', 'fieldWhatsapp', 'fieldCountry', 'fieldBusinessType',
      'fieldInterest', 'fieldEstimatedQuantity', 'fieldOrderType', 'chooseOption', 'fieldMessage', 'messagePlaceholder', 'formSubmit'],
    links: [{ href: '/admin/inquiries', label: '查看收到的询盘' }] },
  { id: 'contact-info', title: '联系信息与运输方式', pattern: /^(info|contact|shipping|cta)/,
    order: ['infoTitle', 'contactEmail', 'contactAddress', 'cta', 'shippingMethods', 'shippingNote'],
    links: [{ href: '/admin/whatsapp', label: '修改全站 WhatsApp 号码' }] },
  { id: 'floating-contact', title: '全站悬浮联系入口', pattern: /^floating/ },
  { id: 'contact-image', title: '联系页 SEO 与社交分享图片', pattern: /^(seo|imageAlt)/ },
];
