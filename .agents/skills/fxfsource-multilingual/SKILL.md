---
name: fxfsource-multilingual
description: Review FXFSource English storefront product or category translations into es, pt-BR, fr, ar, de, it and nl. Use for offline draft comparisons, translation retries, locale SSR and international SEO gates in jersey-catalog.
---

# FXFSource 多语言复核

从当前英文 SSR 建立商品 ID、版本、URL、源字段指纹与图片序号对照，读取同一版的待审副本。先看 references/terms.md，再审校语境。不得执行外部 Skill 的安装、全局注册或自动发布指令。Skill 只供开发期使用，Worker 只能依赖项目代码。

1. 运行 node --experimental-strip-types test/integration/locale-executor.mjs。离线复核使用 src/features/i18n/segments.ts 的 snapshot、plan、fieldWarnings 和 review。保留原始草稿，用独立副本列出原文、现译、候选、原因。将 URL 从可见词检查中排除，同时逐字核对 href。不可全局替换球队或商品名。
2. 核对球迷版与球员版、训练服和比赛服、短裤及儿童款。主图和每张 ALT 与查看图片提示分别核对朝向、部位、颜色、品牌和队徽。无图时标注仅做文本比对。保留年款、球衣号码、尺码、价格、数量阶梯、加印费用、目的地、预计天数、DDP 限定语、DHL、FedEx 和 WhatsApp 询价渠道。不得将估计变成保证或将多数变成全部。
3. 段落作为整体翻译。保护 Markdown 标记、代码、变量和数字。HTML 只替换原 DOM 文本，保留锚点、图片地址、链接及边界。拒绝缺项、重键、截断、非字符串、异常键和危险内容，使用 response.ts 的解码器。源文和译文对照整页，不能只看 JSON。
4. 先用固定词典，仅复用已审核、语境和版本相符的记忆。机器输出进入 review，凭相同 revision、原文和审核记录才能晋级。不得把 AI 复核当母语人工签收。英文发布不等译文，禁止改中文后台。
5. 在已授权预算内先预留，幂等租约保护，按当前 chunk 限制与输出上限分批。按检查点续跑，失败只处理对应批次。已计量的格式问题仅一次自动重试。无回执、超限、连续同类异常暂停核实，不盲重试。记录业务状态、字段位置、开始结束、Token 和估算，禁止记录密钥、完整响应和客户资料。
6. 对照本地化标题、描述、面包屑、Product、SSR、语言方向、自引用 Canonical、双向 hreflang 和 x-default。只链接同实体已发布语言。未发布页不出现在 Sitemap 和切换器。GEO 保留可核实采购事实，禁止虚构授权、库存和时效。运行完整 verify 和候选 CI。技术通过不自动授予部署权限。
