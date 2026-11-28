# FXFSource 分类系统 Phase 2 验收

开发分支为 `feat/catalog-collections`。正式站保持在商品表单版本。开发与验收使用本地 Worker、独立 D1 和 R2 测试桶。

## 后台与前台

- 分类后台沿用「分类管理」。列表可查中英文名称和 Slug，显示父级、直接关联商品数和状态，可直接启停及保存排序。新增和编辑共用表单，支持封面、介绍、独立英文 SEO 标题和描述、Index/Noindex、Follow/Nofollow。Canonical 按正式域名与 Slug 自动生成并只读显示。
- 商品新增和编辑复用已上线的主分类、子分类、球队、类型、袖型、标签及 `release_year` 字段。父子关系由服务端校验。旧商品保留多分类，主分类留空并进入「待确认主分类的商品」列表。
- 前台 Products 导航展示一级分类和二级分类。分类页显示封面、介绍、商品数、排序和分页。目录与分类页支持球队、年份、商品类型、袖型和标签联合筛选。桌面使用侧栏，手机使用右侧抽屉。
- 分类页和商品详情根据真实归属显示面包屑。无明确主分类的商品仍可从原有多个分类访问，面包屑直接从 Products 到商品。

## 复用与自主开发

| 类型 | 代码与作用 |
| --- | --- |
| 复用已有 MinShop 派生代码 | `categories/db.ts` 现有分类树、关联和公开 ID，`CategoryForm.astro` 共用表单，`products/sort.ts` 排序白名单，`pagination.ts` 和目录排序及分页控件，商品卡、Markdown、媒体选择器、R2 引用保护、已有 Sitemap、Product JSON-LD、后台鉴权与缓存标签 |
| 复用已上线 FXFSource 功能 | `products/ProductForm.astro`、`categories/productTaxonomy.ts` 和 `0060_product_editor_fields.sql` 的商品分类与属性，原商品 SEO、询价、图集、阶梯报价及中英文路由 |
| 自主开发 | `categories/collections.ts` 的白名单筛选、查找和历史 URL 解析，`CollectionView.astro`、`CollectionFilters.astro`、`Breadcrumb.astro`、`themes/teal/CollectionMenu.astro`、分类新路由和迁移 |

Hoikka 仅用于筛选设计参考。项目依赖保持现有版本。开源审计和复用清单见同目录的 `category-upgrade-plan.md`。

## 接口

| 方法和路由 | 行为 |
| --- | --- |
| `GET /admin/categories` | 搜索和管理分类，维持原鉴权 |
| `GET /admin/categories/new`、`GET /admin/categories/{id}/edit` | 共用分类表单 |
| `POST /api/admin/categories` | 新建一级或二级分类 |
| `POST /api/admin/categories/{id}` | 编辑分类，或按 `_action=visibility`、`position`、`delete` 更新状态、排序和删除 |
| `GET /admin/products?categoryReview=1` | 列出待确认主分类商品 |
| 既有商品和媒体管理 API | 继续保存商品归属及媒体关系 |
| `GET /products`、`GET /collections/{slug}/` | 产品列表与分类页，接受 `team`、`year`、`type`、`sleeve`、`tag`、`sort`、`dir`、`page` |
| `GET /category/{slug}`、`GET /categories/{slug}` | 对实际存在且可见的分类直达规范地址，包含受支持的查询参数 |
| `GET /zh/collections/{slug}/` 及原中文分类入口 | 中文分类内容与同语言 301，沿用中文 Noindex 规则 |
| `GET /sitemap.xml`、`GET /llms.txt` | 使用当前启用、允许收录的分类规范链接 |

## SEO、缓存与数据

- 英文分类页输出独立 Title、Meta Description、Canonical、H1/H2、BreadcrumbList 和有商品时的 ItemList。商品详情保留 Product JSON-LD。普通分页有各自 Canonical，筛选和非默认排序页使用 Noindex 与基础分类 Canonical。
- Slug 改名时由 D1 保留旧 Slug，旧单数／复数入口和历次名称直接 301 到当前分类。停用分类及停用上级下的分类返回 404。不存在的分类返回 404。
- 分类和商品内容发布继续使用 `catalog` 缓存标签，关联了商品的页面同时使用商品缓存标签。筛选组合不写入公开页面缓存。移除分类前检查商品引用，分类仍被引用时拒绝删除。已用作分类封面的素材不能从媒体库删除，移除分类或清除封面后媒体文件仍留在素材库。
- `0061_catalog_collections.sql` 增量添加分类介绍、封面、SEO、状态与排序字段，旧 Slug 映射表、循环检查和筛选索引。迁移不更改商品 URL、图片和历史分类关联。

本地历史数据迁移对照结果如下。正式库的只读快照见 `category-baseline.md`。

| 指标 | 本地迁移前 | 本地迁移后 |
| --- | ---: | ---: |
| 商品 | 1 | 1 |
| 分类 | 2 | 2 |
| 商品分类关联 | 2 | 2 |
| 上架商品 | 1 | 1 |
| 相册图片引用 | 1 | 1 |
| 商品主图引用 | 1 | 1 |

## 验收范围

独立集成测试覆盖分类增改删、启停、排序、层级与权限，封面上传与媒体引用、主分类人工确认、历史关系保留、五种筛选、分页、SEO、两种语言、旧链接、站点地图和分类变更后的可见性。现有商品回归测试覆盖图片、商品 SEO、阶梯报价及询价。Chrome 预览验证桌面 Products 下拉、侧栏、后台表单，以及 390px 中文抽屉的开关和筛选提交。

单元测试 1,002 项通过，Astro 诊断无错误，现有主题边界、构建检查、脚手架测试、MCP dry-run 和部署预检通过。Windows 的 Bash 集成脚本及单独重跑都在 Wrangler 本地代理的旧商品跳转缓存头检查遇到 `Network connection lost`。独立 Worker 集成测试已另行通过同类商品 301、公开缓存头和分类商品缓存标签检查。本轮待验证项为 Linux CI 的完整检查和获准发布后的 Cloudflare 边缘缓存行为。

## 后续部署与回滚

生产阶段待确认。届时从 GitHub 当前正式提交核对分支基线，读取最新 D1 恢复点并重取商品、分类、关联、上架数和图片引用数。应用 `0061` 后重新比较计数，有不一致先暂停发布并排查。确认后发布指定 GitHub 版本，检查 Worker 流量、公开路由、301、Sitemap、缓存和已登录后台。

如需回滚，先切回上一版 Worker，保留新增字段和已写分类数据。只有数据库内容确需恢复时才评估 Time Travel，并先保护切换后新增或修改的数据。


## 实际变更文件

- `docs/category-baseline.md`
- `docs/category-implementation-report.md`
- `docs/category-upgrade-plan.md`
- `migrations/0061_catalog_collections.sql`
- `package.json`
- `src/features/analytics/events.ts`
- `src/features/cache/public.ts`
- `src/features/categories/Breadcrumb.astro`
- `src/features/categories/CategoryForm.astro`
- `src/features/categories/CollectionFilters.astro`
- `src/features/categories/CollectionView.astro`
- `src/features/categories/collections.ts`
- `src/features/categories/db.ts`
- `src/features/categories/form.ts`
- `src/features/categories/productTaxonomy.ts`
- `src/features/categories/slug.ts`
- `src/features/i18n/adminCopy.ts`
- `src/features/media/db.ts`
- `src/features/media/usage.ts`
- `src/features/navigation/admin.ts`
- `src/features/navigation/db.test.ts`
- `src/features/navigation/db.ts`
- `src/features/products/ProductForm.astro`
- `src/features/products/filter.ts`
- `src/features/storefront/catalog.ts`
- `src/features/storefront/models.ts`
- `src/features/storefront/productDetail.ts`
- `src/layouts/Layout.astro`
- `src/pages/admin/categories/[id]/edit.astro`
- `src/pages/admin/categories/index.astro`
- `src/pages/admin/categories/new.astro`
- `src/pages/admin/products/index.astro`
- `src/pages/api/admin/categories.ts`
- `src/pages/api/admin/categories/[id].ts`
- `src/pages/api/admin/products/[id].ts`
- `src/pages/api/products/[slug].ts`
- `src/pages/categories/[slug].astro`
- `src/pages/category/[slug].astro`
- `src/pages/collections/[slug].astro`
- `src/pages/llms.txt.ts`
- `src/pages/products/[slug].astro`
- `src/pages/products/index.astro`
- `src/pages/sitemap.xml.test.ts`
- `src/pages/sitemap.xml.ts`
- `src/themes/teal/CollectionMenu.astro`
- `src/themes/teal/Header.astro`
- `src/themes/teal/ProductDetail.astro`
- `test/helpers/baselines.mjs`
- `test/integration/catalog-collections.mjs`
- `test/integration/d1-integration.sh`
- `test/integration/media.mjs`
- `test/integration/menus.mjs`
- `test/integration/product-seo.mjs`
- `test/storefront/productDetailLoader.test.ts`
