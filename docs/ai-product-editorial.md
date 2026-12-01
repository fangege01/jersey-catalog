# FXFSource AI 商品文案升级验收

## 原有流程与问题

旧版从来源正文中选取一个主要容器，按块改写后生成标题。标题提示词允许商品名称和 SEO 标题相同，服务端还会截断排在商品类型后面的设计词。标题校验失败时，任务可能停在生成阶段，无法留下草稿供管理员补救。旧版报价正文只显示起价或待确认。

## 新流程

1. 保留可识别正文容器中的标题、段落、列表和规格，按原顺序去重。来源报价和商业宣传保留为后台参考。模型输入剔除未经确认的品质宣称和来源 SKU。
2. 复用已配置的 DeepSeek 模型与服务端密钥，逐张读取来源图片。记录角度、颜色、图案、领口、袖口、侧面和可见标记。无法可靠识别的图片在档案中标记。
3. 将型号身份、可核实规格、实际图片观察、冲突和待核实事项分别保存。文案生成引用档案中的证据编号，并对缺失 SEO 字段进行单独补全。
4. 独立请求审核标题与描述，各按六个维度评分。代码检查身份和年份、重复的系列标题、设计证据、禁用表达及字段完整性。审核中的阻断意见须引用实际草稿文字。低于 70 分最多重生成两次。低于 85 分或仍有冲突时保留待人工审核草稿。
5. 服务端注入批发、定制、运输和联系段落。默认四档为 US$14、12、10、9，节省金额以首档计算为 US$2、4、5。该配置用于草稿正文，实际售价来自商品编辑器。商品售价修改后，既有保存流程同步批发段落。
6. 保留按实际图片 ID 审核 ALT 的流程。现有草稿可以生成 SEO 建议，管理员核对后应用。若商品字段已被其他操作修改，需要重新生成建议，避免覆盖人工内容。

## 文件与数据

| 文件 | 变更 |
| --- | --- |
| `src/features/ai-products/source.ts`、`sourceDetails.ts` | 来源正文、图集顺序及采集缺项 |
| `src/features/ai-products/models.ts`、`editorial.ts`、`workflow.ts` | 视觉识别、资料策划、结构化草稿、独立审核与队列 |
| `src/features/ai-products/settings.ts`、`descriptionCopy.ts`、`pricingCopy.ts` | 报价配置、段落和差额计算 |
| `src/pages/admin/imports.astro`、`src/pages/api/admin/ai-products.ts` | 事实与评分展示、SEO 建议预览与确认 |
| `src/features/ai-products/pricingCopy.test.ts`、`test/integration/ai-product-workflow.mjs` | 价格、SEO 补全、审核误报和完整草稿流程验证 |

复用现有 D1 任务、设置及图片审核表的 JSON 存储，无数据库迁移。旧草稿继续使用原商品记录。隔离站使用独立 D1、R2、KV 和队列。用于对比的测试草稿均保留在隔离站。

## 五款真实商品验收

2026 年 12 月 1 日，在隔离站对同五个公开来源分别使用旧版和第二轮修正运行真实 DeepSeek。五个来源页面均返回 HTTP 200。下表为真实 D1 记录。两项分数均使用新版各 100 分的量表，旧版没有可对比的评分。

| 真实商品 | 旧版 | 新版草稿商品名 | 标题 / 描述 | 正文块 / 参考图 ALT |
| --- | --- | --- | --- | --- |
| [主场](https://www.jerseys.cc/product.php?slug=2025-2026-player-version-argentina-home-jersey-1-1-thai-quality) | 标题或 SEO 校验失败，未生成草稿 | Argentina 2026 Home Player Version Football Shirt | 0 / 0 | 11 / 7 of 8 |
| [客场](https://www.jerseys.cc/product.php?slug=2026-player-version-argentina-away-jersey-1-1-thai-quality) | Argentina 2026 Away Player Version Football Shirt | Argentina 2026 Away Player Version Football Shirt | 0 / 0 | 13 / 9 of 9 |
| [特别版 02](https://www.jerseys.cc/product.php?slug=2026-player-version-argentina-special-edition-02-football-shirt-1-1-thai-quality) | Argentina 2026 Special Edition 02 Player Version Football Shirt | 2026 Player Version Argentina Special Edition 02 Football Shirt | 86 / 84 | 14 / 10 of 11 |
| [守门员](https://www.jerseys.cc/product.php?slug=2026-player-version-argentina-goalkeeper-football-shirt-1-1-thai-quality) | Argentina 2026 Player Version Goalkeeper Football Shirt | 2026 Player Version Argentina Goalkeeper Football Shirt | 86 / 87 | 11 / 10 of 11 |
| [赛前训练衫](https://www.jerseys.cc/product.php?slug=2026-player-version-argentina-pre-match-gear-football-shirt-1-1-thai-quality) | Argentina 2026 Player Version Pre-Match Football Shirt | 2026 Argentina Pre-Match Player Version Football Shirt | 82 / 82 | 14 / 8 of 9 |

第二轮共生成 5 份草稿，均保持下架且实际价格为 0。五份草稿正文均含最后一档节省 US$5。特别版识别出蓝白人字纹，赛前训练衫识别出放射印花。标题虽然覆盖不同款式，多数还未体现具体设计差异。主场和客场的独立审核未返回有效评分，使用了安全回退文案。其余草稿也因低于质量阈值或参考图片缺项保留待人工审核。真实图结果为参考 ALT 候选，五款正式上传图的逐张人工对照尚未完成。

本地 1,016 个单元用例、11 套 Node 集成测试、Astro 诊断与构建、构建 CSS 检查和隔离 Wrangler 预检均通过。AI 集成用例另外覆盖 SEO 字段补全、忽略审核中仅出现在来源的引文、实际图 WebP 上传与 ALT 确认、修改实际报价及手动上架。当前 Windows 环境缺少 Bash 和 npm，未执行完整 `npm run verify` 的 Bash、MCP 及脚手架步骤。

## 构建、部署与回滚

隔离 Worker 为 `fxf-ai-workflow-qa`，对照版本为 `689fb7c6-ffea-4774-9ea6-5c1f07322fd5`，首轮升级版本为 `58b8dcfd-0af3-42db-a1de-eac103bdc855`，第二轮修正为 `e628da6d-d096-43d4-879b-552808d47da8`。正式发布需要另行确认。若隔离验证后决定撤回，切回上一已验证 Worker 版本即可。已生成的草稿和图片对象会保留，数据回退应按需要单独审核。
