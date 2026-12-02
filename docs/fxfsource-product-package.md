# FXFSource 商品资料包 ZIP v1.0

## 代码审计与实施

复用 `/admin/imports` 的 AI 模型设置、链接分析、最近任务和待发布入口。ZIP 入口使用同一后台登录与 Toast。商品建档经过现有商品、价格、分类和 Slug 校验，再用 D1 原子批处理写入商品、分类关系和同一张 AI 任务表。图片继续通过现有编辑器上传到 R2，发布仍使用人工确认。GitHub 核对了 `main` 和 `feat/ai-product-workflow` 的远端提交，开发基于工作区的最新 AI 工作流提交 `85ecf58`。

本次增加 `0066_product_package_import.sql`，为资料包编号、内容校验值和同名资料包档案增加唯一索引。现有任务和商品结构沿用。重复确认时，唯一约束和 D1 批处理可防止半条商品记录或重复任务。

## 文件结构

ZIP 根目录放置以下十个 UTF-8 文件。支持常规 Store 和 Deflate，整包及解压总量各限 512 KB，单文件限 128 KB。目录、额外文件、加密、ZIP64 和符号链接均会拒绝。

| 文件 | 字段 |
| --- | --- |
| `manifest.json` | `package_version: "1.0"`、`package_id`、`created_at`、`source_url`、`product_name`、`files`、`checksum` |
| `product.json` | `product_name`、`product_description`、`category`、`subcategory`、`product_type`、`team`、`release_year`、`version`、`sleeve_type`、`slug`、`source_url`。描述字段可填 `product-description.md`，也可填写与文件内容相同的 Markdown |
| `product-description.md` | 英文原创新文案的 Markdown，不含嵌入 HTML 或图片 |
| `seo-metadata.json` | `seo_title`、`meta_description`、`url_slug`、`primary_keyword`、`secondary_keywords` 数组。标题不能附带品牌后缀 |
| `pricing.json` | `currency: "USD"`、`source: "competitor"`、`tiers` 数组；每项含 `min_quantity`、`max_quantity`、`original_price`、`unit_price` |
| `image-alt.csv` | `image_index,image_filename,image_position,image_alt,image_description`。编号和位置为不重复的正整数，从 1 开始 |
| `keyword-research.csv` | `keyword,keyword_type,search_intent,target_market,placement,data_source,verified_status`。没有真实量化数据时不要填写虚构数据 |
| `competitor-analysis.md` | 私有来源分析和创作建议；正文以 `product-description.md` 为准 |
| `internal-links.json` | 数组，每项有 `target_category`、`anchor_text`、`suggested_url`、`link_type`。`suggested_url` 可留空，填写时使用站内相对路径 |
| `seo-quality-report.json` | `total_score`、`keyword_score`、`title_score`、`description_score`、`meta_score`、`image_alt_score`、`originality_score`、`factual_accuracy_score`，以及 `recommendations` 字符串数组。低于 90 分显示提醒 |

`manifest.files` 是除清单本身以外的九个文件名与其原始字节 SHA-256 小写十六进制值的映射。`manifest.checksum` 是把九行 `文件名:小写SHA-256` 按上表顺序使用 LF 连接后的 SHA-256。行尾不添加额外换行。CSV 允许引号和双引号转义。

## 价格、分类和 ALT

原始 ZIP 在预览与确认请求中直接从内存解析，D1 只保留已解析的资料及原始文件名，R2 未写入 ZIP 或临时解析文件。最近处理记录和资料包详情显示「原始资料包已清理」。该状态无需迁移、清理请求或操作日志，资料包记录继续关联商品。可查看和编辑仍存在的商品。

- `$16+` 和 `$16` 都映射为 16 美元，写入现有基础价或阶梯价。原字符串保留在私有任务。系统同时核对 `unit_price` 数字与 `original_price` 一致。价格缺失时省略该档，编辑器显示空值。
- 只有来源数量与目标四档完全相同才自动填档。其他区间预览原始映射，管理员填写并确认目标档位。导入不会覆盖旧报价或已发布商品。
- 分类可填写现有名称、中文名称、Slug 或 public ID。找不到唯一匹配时由管理员确认先保存草稿并补齐分类。商品版本保存在档案并映射为现有商品标签。
- 上传实际图片时按插入位置预填资料包 ALT。后台可按新位置核对建议、重新选择资料包条目或手工填写。审核一经确认按实际图片 ID 保存，排序保留已确认的 ALT。资料包仅存描述，同行图片不会被读取或导入。删除图片沿用现有图集和数据库关联清理。
- SEO 关键词、竞品分析和内链建议保存在私有任务数据。它们不直接进入公开商品正文或自动创建链接。
- 商品编辑器的「前台草稿预览」复用当前商品详情组件。预览位于后台鉴权路径并返回 private、no-store、noindex；公开商品地址及 Sitemap 仍排除未上架草稿。

## 部署与回滚

在独立 Worker 与 D1 上先按迁移顺序应用 `0066`，然后构建并部署 Worker。使用管理员测试样本完成预览、确认、重复导入、ALT 审核、草稿公开 404 和 Sitemap 检查。正式环境在明确批准后采用相同顺序。回滚 Worker 代码可保留这三个索引和已导入的待审核草稿。删除草稿及任务需单独确认。

本地运行 `npm ci` 后，执行 `npm run db:migrate` 和 `npm run dev`。回归入口为 `npm run verify`，其中 AI 工作流集成脚本从空的 Miniflare D1 按顺序加载迁移。图像测试所用 R2 由本地 Miniflare 模拟。

## 文件清单

| 路径 | 作用 |
| --- | --- |
| `src/features/ai-products/packageZip.ts`、`productPackage.ts` | ZIP、CRC、SHA-256、JSON、CSV 校验及价格映射 |
| `src/features/ai-products/ProductPackageImport.astro`、`src/pages/admin/imports.astro` | 上传、预览、确认、统一任务记录及 ALT 审核 |
| `src/pages/api/admin/product-package.ts`、`src/features/products/db.ts` | 服务端重新校验及 D1 原子建档 |
| `src/pages/api/admin/ai-products.ts`、`src/pages/api/admin/products/[id]/images.ts`、`src/features/ai-products/source.ts` | 资料包 ALT 候选、原有上传及人工确认 |
| `src/pages/admin/products/[id]/preview.astro`、`src/features/storefront/productDetail.ts`、`src/features/products/ProductEditor.astro` | 管理员私有前台预览 |
| `src/features/ai-products/productPackage.test.ts`、`test/integration/product-package-fixture.mjs`、`test/integration/ai-product-workflow.mjs` | 隔离测试资料包、价格、安全和工作流验证 |
| `migrations/0066_product_package_import.sql` | 三项待发布任务唯一索引 |
