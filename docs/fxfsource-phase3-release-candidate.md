# FXFSource Phase 3 发布候选验收

记录日期为 2026-11-29，Asia/Shanghai。功能版本为 `35bbe2da55ab6e3e423285b85ec0074eb178fa1e`。此次只增加隔离验证流程、可重现的测试入口和验收报告。生产站、生产数据库、生产对象存储、正式 Worker 和正式站配置均无变更。

## 版本与迁移

- 分支 `feat/fxfsource-final-integration`。原整合提交为 `476a10b`，`35bbe2d` 包含之前的浏览器反馈修复和整合报告。
- 发布候选验证提交为 `bb773872be55ee5dd3f35a8111dc9d3b5981cab4`。用 `git diff 35bbe2d..bb77387` 可核对新增范围。
- 唯一新增迁移为 `0061_catalog_collections.sql`，前置版本为 `0060_product_editor_fields.sql`。测试比较了 60 件商品、12 个分类、120 条关联、48 件上架商品、60 个主图引用、180 条相册图片记录、15 件未设主要分类商品和 48 条商品历史 Slug。逐条匹配，外键检查无异常。

## 回归检查

Windows 上 1,006 项单元测试通过，Astro 检查 0 错误、0 警告，构建和产物 CSS 检查通过。迁移压力、商品 SEO、分类、预订、退款、素材、导航、访客访问和配送共九套 Node 集成通过。测试会验证商品全部字段在编辑后保留、独立图片 ALT、主图和排序、阶梯报价、前台 SEO、分类导航、筛选、面包屑、Sitemap 及中英文路由。

Chrome 复测通过商品新增和编辑、防重提交、断网保留草稿、实际服务器拒绝时的错误通知、删除确认、刷新后消费状态、JPEG/PNG/WebP 转换、透明通道、最长边 2,400 px、图片 ALT、主图、删除成功和失败。检查了桌面 Products 分类导航、768 px 平板图片 SEO 和 390 px 中文筛选抽屉。

## Windows 代理排查

原 `wrangler dev --local` 在独立临时存储中启动。同一路径第一次 `GET /product/sample-tee` 返回 301，后续缓存头检查收到代理生成的 500，响应正文为 `Error: Network connection lost`，栈指向 Miniflare 核心 `service.fetch()`。独立 Workers 测试确认旧网址的 301、Location 和公开缓存头。保留原 Bash 输出和完整 Wrangler 日志。

新增 `D1_TEST_RUNTIME=miniflare bash test/integration/d1-integration.sh`，该入口沿用 Wrangler 的 `v3` 本地持久化布局、同一数据库标识以及全部原有断言。Windows 已实测通过迁移、种子、本地数据读取、旧商品 301、缓存头及定时任务。原生入口仍是默认值，代理失败仍以失败退出。该结果和 Ubuntu 原生代理通过的结果支持故障位于 Windows 本地预览路径，尚未定位到其内部的具体缺陷。

Windows 随后在该运行模式下完整执行 `npm run verify`，退出码为 0。1,006 项单元测试、9 套 Node 集成、Bash 集成、MCP dry-run、14 项脚手架测试与打包全部通过。

## Linux CI

独立私有仓库为 [fxfsource-phase3-ci](https://github.com/fangege01/fxfsource-phase3-ci)。验证流程只接受该仓库的 `phase3-verify` 分支推送或人工触发。使用 Ubuntu、Node 22、锁定依赖和本地测试绑定。主流程执行 `npm run verify`，另执行本地部署预检。失败时保留原失败和日志，并继续运行相关诊断与独立检查。

[首轮 Ubuntu CI](https://github.com/fangege01/fxfsource-phase3-ci/actions/runs/46171851965) 与 [最终候选 Ubuntu CI](https://github.com/fangege01/fxfsource-phase3-ci/actions/runs/46172126270) 均成功。最终候选于北京时间 2026-11-29 01:48 通过，包含两套锁定依赖安装、1,006 项单元测试、Astro diagnostics 和构建、9 套 Node 集成、原生 Wrangler Bash 集成、MCP 类型与打包、脚手架及部署预检。

## Cloudflare 边缘缓存

真实 CDN 边缘验收已通过。Worker 部署在 `FXFSource Test Isolated` 的独立 `workers.dev` 地址 [fxf-release-candidate-phase3](https://fxf-release-candidate-phase3.fxf-isolated-edge-20261129.workers.dev/)，版本 ID 为 `0561a9da-adf5-4896-9719-021058b92a54`。上线产物对应候选验证提交 `bb773872be55ee5dd3f35a8111dc9d3b5981cab4` 的业务代码。远端读取部署版本并逐一核对以下绑定。D1 使用空白测试库，已应用 62 个迁移，只写入模拟数据。Worker 没有绑定正式站路由或 DNS。

| 绑定 | 测试资源 |
| --- | --- |
| DB | `fxf-release-candidate-phase3-db` |
| BUCKET | `fxf-release-candidate-phase3-images` |
| FILES | `fxf-release-candidate-phase3-files` |
| SESSION | `fxf-release-candidate-phase3-kv` |

63 次 Worker HTTP 请求的 Cloudflare Ray ID 均带 `LAX` 节点后缀。测试先确认页面已从该节点返回 `HIT`，再执行后台写入并核对测试 D1，随后向同一节点请求未加绕缓存参数的原 URL。下表耗时为第一次观察到更新的时间上界，从保存成功响应起算，Sitemap 新增一项从创建请求开始计时。结果只覆盖本次观测节点。

| 验收项 | 同一节点观测 | 首个正确响应 Ray ID |
| --- | --- | --- |
| 分类新增与名称、介绍更新 | 已缓存的分类更改后，755 ms 返回 `200 MISS` 和新名称、介绍 | `a61b7412dcf3a5d1-LAX` |
| 商品从分类 A 换到 B | A 在 745 ms 移除，B 在 1,202 ms 显示，两页均为 `200 MISS` | `a61b7423bbefa5d1-LAX`、`a61b7426fd6da5d1-LAX` |
| 商品详情更新 | 599 ms 返回 `200 MISS` 和新描述，新版随后进入 CDN 缓存 | `a61b74356ee5a5d1-LAX`，新版 `HIT` 为 `a61b77f1ad9b2ab4-LAX` |
| 分类停用 | 567 ms 返回 `404 BYPASS`，`Cache-Control: private, no-store` | `a61b7441f941a5d1-LAX` |
| Sitemap 新增与停用 | 834 ms 出现分类，357 ms 移除，两次首次观测均为 `200 MISS` | `a61b744fd89aa5d1-LAX`、`a61b7454a9cb0145-LAX` |
| 筛选、排序、分页 | team、year、type、sleeve、tag、组合、筛选分页和正反排序均返回正确结果。两个访客上下文交替请求均为 `BYPASS`、`private, no-store`。有效筛选分页分别返回 24 和 2 项，普通无筛选分页按现行策略可公开缓存 | `a61b77dd48fa2ab4-LAX`、`a61b74979c52a5d1-LAX` |
| 历史网址 | 旧分类和旧商品地址均返回 `301` 与正确的 `Location` | `a61b74a2e91c2b83-LAX`、`a61b74a5eb55a5d1-LAX` |

原始证据为 `fxf-phase3-edge-http.jsonl`、`fxf-phase3-edge-cases.json` 和 `fxf-phase3-edge-isolation.json`，包含 UTC 时间、完整 URL、响应选定头、正文 SHA-256、内容标记、边缘节点和传播观测。浏览器侧的 `Cache-Tag` 记录为空。Cloudflare 在下发给客户端前消耗并剥除该头，因此外部 HTTP 证据确认了缓存失效结果，无法单独区分应用使用标签清理还是触发了兜底清理。所有线上验收用例通过，无需修复业务代码。[Cloudflare Workers Cache 配置](https://developers.cloudflare.com/workers/cache/configuration/#cache-tag)

## 正式部署与回滚

1. Linux 验证和隔离 Cloudflare 边缘验收已通过。收到正式发布确认后，核对候选 SHA、正式 Worker 版本、绑定和当前 D1 迁移版本。
2. 记录正式 D1 Time Travel 恢复点及商品、分类、关联、上架、主图和相册数据基线。执行唯一的增量迁移 `0061`，重新核对计数与代表商品。遇到差异先暂停发布。
3. 发布核对后的 Worker 版本。验证正式域名、商品旧链接、英中页面、图片、后台保存、Sitemap、Cache-Control 和 Cache-Tag。
4. 应用回归时优先回滚到已记录的上一个 Worker 版本，再核对缓存。增量 D1 结构本身可保留。若确认迁移造成数据异常，先评估并保全上线后的写入，再经单独确认执行 D1 恢复。历史 R2 对象和图片链接原位保留。
