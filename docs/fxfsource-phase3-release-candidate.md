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

本地集成覆盖分类新增、编辑、停用 404、商品换分类、商品更新、Sitemap、301、筛选 `private, no-store`、Cache-Tag 和清理逻辑。真实 CDN 命中和边缘传播需使用独立 Worker。Cloudflare 当前连接未授权 `FXFSource Test Isolated`，定向读取该账户 D1 返回 401。自动审批另拦截了跨账户枚举，原因是范围超出本轮明确的测试权限。线上预发未部署，暂无 CDN HIT 和清理传播的响应头证据。恢复测试账户授权后，应使用独立 Worker、D1、R2 和 KV，并记录测试时间、HTTP 状态、Location、Cache-Control、Cache-Tag 及 Cf-Cache-Status。

预发使用测试 Worker 的独立访问地址和规范域名配置。迁移空白测试库，仅写入模拟商品和分类。在同一边缘节点重复请求直到观察到缓存命中，再执行分类编辑、商品换分类或商品更新。保存后重新请求旧 URL、详情、分类和 Sitemap，记录命中状态、Cloudflare Ray ID 和新内容出现时间。停用分类后的 404 与各筛选组合另外记录响应头。这样可区分源站数据已更新与边缘旧缓存已清除。

## 正式部署与回滚

1. 等待 Linux 验证和隔离 Cloudflare 边缘验收。收到正式发布确认后，核对候选 SHA、正式 Worker 版本、绑定和当前 D1 迁移版本。
2. 记录正式 D1 Time Travel 恢复点及商品、分类、关联、上架、主图和相册数据基线。执行唯一的增量迁移 `0061`，重新核对计数与代表商品。遇到差异先暂停发布。
3. 发布核对后的 Worker 版本。验证正式域名、商品旧链接、英中页面、图片、后台保存、Sitemap、Cache-Control 和 Cache-Tag。
4. 应用回归时优先回滚到已记录的上一个 Worker 版本，再核对缓存。增量 D1 结构本身可保留。若确认迁移造成数据异常，先评估并保全上线后的写入，再经单独确认执行 D1 恢复。历史 R2 对象和图片链接原位保留。
