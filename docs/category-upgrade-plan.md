# FXFSource 分类系统源码审计与迁移计划

审计日期 2026-11-28。以下判断基于两个仓库的固定提交及 FXFSource 当前分支的实际源码。

## MinShop

在提交 [c964bf7](https://github.com/ddyy/minshop/tree/c964bf746926ae039a97d69720eee26fb97ba06f) 中，Astro 服务端渲染运行于 Workers，D1 存分类和产品，R2 存媒体。分类的自引用父级、唯一 slug 和商品多对多关联见 [004 迁移](https://github.com/ddyy/minshop/blob/c964bf746926ae039a97d69720eee26fb97ba06f/migrations/0004_categories.sql)。[分类数据层](https://github.com/ddyy/minshop/blob/c964bf746926ae039a97d69720eee26fb97ba06f/src/features/categories/db.ts) 实现递归查祖先、后代、分类商品和计数。后台共用 [CategoryForm](https://github.com/ddyy/minshop/blob/c964bf746926ae039a97d69720eee26fb97ba06f/src/features/categories/CategoryForm.astro)，通过 [新增接口](https://github.com/ddyy/minshop/blob/c964bf746926ae039a97d69720eee26fb97ba06f/src/pages/api/admin/categories.ts) 与 [编辑、删除接口](https://github.com/ddyy/minshop/blob/c964bf746926ae039a97d69720eee26fb97ba06f/src/pages/api/admin/categories/%5Bid%5D.ts) 写入。编辑验证父级并清理目录缓存。前台 [分类路由](https://github.com/ddyy/minshop/blob/c964bf746926ae039a97d69720eee26fb97ba06f/src/pages/categories/%5Bslug%5D.astro) 渲染分页和面包屑，[Sitemap](https://github.com/ddyy/minshop/blob/c964bf746926ae039a97d69720eee26fb97ba06f/src/pages/sitemap.xml.ts) 列出分类。

已读取 [MIT LICENSE](https://github.com/ddyy/minshop/blob/c964bf746926ae039a97d69720eee26fb97ba06f/LICENSE)。FXFSource 仓库已有 Daniel Yang 的版权和许可证全文，继续保留。现有 MinShop 派生代码已接上 FXFSource 的中英文字段、主题和发布流程，优先复用仓库内版本。

## Hoikka

在提交 [f4951c1](https://github.com/mhernesniemi/hoikka/tree/f4951c1e7f2b1e38bd5136e9d0e4cbe4d6b7d722) 中，SvelteKit 通过 Drizzle 访问 SQLite 或 D1。[数据库定义](https://github.com/mhernesniemi/hoikka/blob/f4951c1e7f2b1e38bd5136e9d0e4cbe4d6b7d722/src/lib/server/db/schema.ts) 将分类、筛选维度、候选值、商品关联和集合规则拆开。[分类服务](https://github.com/mhernesniemi/hoikka/blob/f4951c1e7f2b1e38bd5136e9d0e4cbe4d6b7d722/src/lib/server/services/categories.ts) 管理分类树及路径，后台使用 SvelteKit [表单 actions](https://github.com/mhernesniemi/hoikka/blob/f4951c1e7f2b1e38bd5136e9d0e4cbe4d6b7d722/src/routes/admin/categories/%2Bpage.server.ts)。[前台分类加载器](https://github.com/mhernesniemi/hoikka/blob/f4951c1e7f2b1e38bd5136e9d0e4cbe4d6b7d722/src/routes/%28storefront%29/category/%5B...path%5D/%2Bpage.server.ts) 验证完整层级路径，再交给商品查询做分面筛选。

[集合规则](https://github.com/mhernesniemi/hoikka/blob/f4951c1e7f2b1e38bd5136e9d0e4cbe4d6b7d722/src/lib/server/services/collections.ts) 用规则计算匹配商品。[商品搜索](https://github.com/mhernesniemi/hoikka/blob/f4951c1e7f2b1e38bd5136e9d0e4cbe4d6b7d722/src/lib/server/services/product-search.ts) 解析 URL 筛选并接入客户分组价。客户分组价与 FXFSource 的按件数分档报价属于不同的定价模型。[SEO](https://github.com/mhernesniemi/hoikka/blob/f4951c1e7f2b1e38bd5136e9d0e4cbe4d6b7d722/src/lib/seo.ts) 生成商品 JSON-LD，[缓存](https://github.com/mhernesniemi/hoikka/blob/f4951c1e7f2b1e38bd5136e9d0e4cbe4d6b7d722/src/lib/server/edge-cache.ts) 在后台写入后更新 KV 版本。

README 和 [package.json](https://github.com/mhernesniemi/hoikka/blob/f4951c1e7f2b1e38bd5136e9d0e4cbe4d6b7d722/package.json) 标注 MIT，但所查提交的文件树没有许可证全文，GitHub 许可证接口也返回 404。仅借鉴功能设计，避免复制源文件。Svelte 组件、表单 actions、Drizzle 模型、FTS 列和缓存版本与 Astro/D1 现有接口不兼容。未安装或执行 Hoikka 的依赖，安全审阅限于上述接入面及依赖清单。

## FXFSource 现状及复用清单

- **直接复用**。现有 `categories`、`product_categories`、公开 `cat_` ID、D1 查询、共用分类表单与管理接口、媒体选择器和 R2 访问、商品卡和分页、翻译、SEO 布局、商品 Product JSON-LD 和缓存标签。
- **适配**。后台增加分类检索、状态、排序、介绍、图片和 SEO。保留现有分类数量、分类管理入口和新增／编辑模式。目录与商品详情统一导向新的分类入口。调整 Sitemap、公开缓存键、统计路径、站内分类链接和语言路径。现有中英文商品详情地址及现有中文索引规则沿用。
- **独立实现**。增加唯一主要分类与可选子分类，使用稳定的类别引用；球队、商品类型、袖型和标签独立存储，年份复用 `release_year`。实现经过校验的服务端筛选、移动端抽屉、分类面包屑结构化数据及旧 slug 重定向。目录列表可输出 ItemList，单商品继续由已有详情页输出 Product。阶段内不引入 Hoikka 的客户分组定价或规则集合引擎。
- **接入风险**。后台入口使用 Astro 管理鉴权，关系校验保留在服务端。SQL 值绑定，排序字段白名单化。分类介绍走已有安全文案渲染。分类封面使用素材库现有对象，删除检查须识别其引用。当前锁文件为 Astro 7.1.6、适配器 14.1.7、Wrangler 4.118.0，近期 npm 审计曾报告既有依赖告警。分类升级不扩大运行时依赖，既有依赖整改单独验证。

## 迁移、测试与回滚

1. 创建开发分支和代码基线。用独立本地 D1 和测试数据验证迁移。生产切换前保存 D1 恢复点及路由、迁移版本和关键记录统计，由用户确认生产操作。
2. 使用新增表或新增列扩展旧分类与商品结构。旧分类默认启用，排序默认沿用名称。对历史多重归属保留全部关系，避免自动猜测主要分类。现存多于两层的分类保留，后台新增或改动时限制为两层。商品与分类的历史 URL 和已有出版数据保留。
3. 新规范分类地址为 `/collections/{slug}/`。旧 `/categories/`、`/category/` 和曾用 slug 按实际归属直接 301 到新地址，保留有效查询参数；禁用和不存在的分类返回 404。筛选页输出清晰的 canonical 和索引策略，Sitemap 收录可索引分类地址。
4. 在本地测试全新和历史数据迁移、后台分类 CRUD、归属和属性保存、停用、改名、旧链接、商品详情、筛选分页、移动布局及缓存刷新。预发布如需 Cloudflare 资源，使用独立测试绑定。
5. 发布后检查旧入口 301、新页面 200、筛选、Sitemap 和现有商品页。需要回滚时先恢复上一 Worker 版本。新增数据结构保留，以免丢失发布后的编辑。确需回退数据库时，先对比并保护切换期间的新增数据。
