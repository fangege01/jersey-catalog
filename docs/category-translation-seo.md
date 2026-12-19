# FXFSource 分类管理第一阶段

后台以中文编辑分类，公开分类页使用已保存的英文内容。国家队、俱乐部球队和足球联赛是新增分类的三个一级入口。后台「标准分类与历史映射预览」列出建议的名称、Slug、父级、当前记录和直接关联商品数，供管理员决定是否合并或移动历史分类。

## 源码审计

- 中文分类表单提交 `name_zh` 时，创建和编辑接口跳过了原来的英文翻译分支。创建接口还将中文名称写进了 `categories.name`，英文页面从这里取标题。
- 原 Slug 生成逻辑去除纯中文后使用 `category` 兜底，造成多个中文分类使用无意义的地址。
- `CANONICAL_ORIGIN` 未配置时，后台预览使用浏览器当前的请求来源。从正式 `workers.dev` 打开后台时会得到临时域名。分类预览、前台和 Sitemap 现在识别该正式 Worker，并沿用配置的其它隔离环境域名。
- 正式站只读检查中，`/collections/category/` 和 `/zh/collections/category/` 都返回 200，各显示 1 件商品。英文页面标题仍为「国家队 — FXF」，当前 Sitemap 包含旧英文地址。中文页含 `noindex`，不应据此推定搜索引擎历史收录状态。

## 数据和操作

- 中文原文继续保存于 `storefront_translations`，英文名称、介绍和 SEO 使用 `categories` 的现有字段。`0065` 增加翻译任务表及可空的 `standard_key`，为新录入的标准分类防止并发重复创建。迁移不回填历史分类，不触碰商品或图片关联。
- 标准名称词典提供可确认的名称和 Slug。分类介绍和 SEO 使用商品工作流现有的 DeepSeek 配置和加密密钥。新增或编辑保存后，Worker 发起翻译，现有定时任务处理失败重试和超时租约。访问公开页面只读已保存的内容。
- 分类名称、介绍、SEO 标题和描述各只有一项。全英文新增直接使用原文，中文自动提交翻译，混填时保留单独填写的英文字段。仅失败且没有已确认译文时，编辑页会显示重试入口。历史人工确认译文不会被这些操作覆盖。
- 保存缺失译文的历史分类可触发补全。映射预览发现的重复项、非标准父级和有歧义的分类，需要人工审核。修正 `category` 等旧 Slug 时，沿用既有 301 机制和分类 ID。
- 公开导航不再提供语言切换。已有 `/zh` 路由和既有 `noindex` 策略保留，英文 Sitemap 不包含中文地址。

## 文件清单

- `src/features/categories/` 的 `CategoryForm.astro`、`CollectionView.astro`、`collections.ts`、`db.ts`、`form.ts`、`slug.ts`、`origin.ts`、`taxonomy.ts`、`translation.ts`、`translationCopy.ts` 和 `taxonomy.test.ts`。
- 分类后台列表与编辑页，以及 `/api/admin/categories` 和 `/api/admin/categories/[id]`。
- `src/pages/collections/[slug].astro`、`src/pages/sitemap.xml.ts`、`src/layouts/Layout.astro` 和 `src/worker.ts`。
- `migrations/0065_category_translation_jobs.sql` 和 `test/integration/catalog-collections.mjs`。

## 发布和回滚

1. 在隔离 Worker 验证实际 DeepSeek 翻译，并用当前生产配置核对规范域名、队列及密钥绑定。确认待执行迁移只包含获批的增量版本。
2. 发布前记录正式 Worker 版本、D1 Time Travel 书签、分类及商品关联基线。应用 `0065` 后复查原分类 ID、Slug、商品关联及封面引用。
3. 激活核验过的新 Worker，再检查后台操作、英文分类页、Canonical、Sitemap 和历史 301。正式历史分类的补全、移动和 Slug 修正按管理员确认逐项执行。
4. 如需回滚代码，恢复发布前的 Worker 版本，保留 `0065` 新增的表、列和索引。只有确认发生数据事故并评估恢复点之后的业务写入时，才单独决定是否执行 D1 时间点恢复。
