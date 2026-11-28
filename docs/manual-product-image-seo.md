# 手动商品图片 SEO 验收

开发分支 `feat/manual-image-seo` 基于正式站提交 `9a9180e`。分类开发保存在独立分支。本次使用现有 D1 字段和 R2 对象路径，发布无需数据库迁移。

## 使用流程

- 后台新增或编辑商品时，可以上传 JPEG、PNG 和 WebP。浏览器解码并以 86% 质量编码为 WebP，最长边 2,400 像素，按比例缩放并保留透明通道。原生 WebP 经解码和格式验证后复用其内容。Worker 对上传字节再次检查，按 `image/webp` 写入 R2。可用的 Images 绑定为直接上传原格式的 API 调用提供转换，未配置该绑定时直接 API 上传须提交 WebP。
- 每批最多 30 张、合计 60 MB、每张 5 MB。Worker 按保存时的商品 Slug、序号及唯一标识生成文件名。排序、设置主图、改商品名都沿用已有文件地址。素材库选图会生成独立商品图，原素材可继续使用。
- 文件名只读，ALT 默认空白。管理员可手动填写并逐张保存。保存接口按商品 ID、图片 ID 和当前对象键精确更新，返回数据库写入结果。卡片显示处理中、成功或失败，阻止同一张图片重复提交。失败保留文本。商品详情图直接输出对应 ALT，未填写时输出空 ALT。
- 历史路径、别名和曾保存的 ALT、Title、Caption 留在数据库。历史非 WebP 图片继续以原格式和原地址读取。商品表单中的逐图设置只显示文件名和 ALT。采集软件的独立导入协议和已审批的中文图片翻译继续兼容。

## 文件清单

| 范围 | 文件 |
| --- | --- |
| 格式验证、转换与写入 | `src/features/products/webp.ts`、`productImageBrowser.ts`、`productImageUpload.ts` |
| 稳定命名与资源格式 | `src/features/media/seoName.ts`、`upload.ts`、`src/features/products/image.ts` |
| 逐图编辑、保存反馈 | `src/features/products/ImageSeoFields.astro`、`ProductEditor.astro`、`productEditorClient.ts`、`productImageSeoClient.ts` |
| 校验、读写与前台 ALT | `src/features/products/db.ts`、`imageSeo.ts`、`src/features/media/db.ts`、`src/features/storefront/productDetail.ts` |
| 新增、编辑与相册接口 | `src/pages/api/admin/products.ts`、`products/[id].ts`、`products/[id]/images.ts` |
| 回归验收 | `test/integration/product-seo.mjs` |

## 已验证

- Chrome 在本地测试站实际上传 JPG、JPEG、有透明背景的 PNG 和 WebP，核对 R2 路径、响应类型、实际 WebP 格式、图片尺寸和透明像素。
- Chrome 验证相同图片快速提交两次只发一次请求、保存中状态、绿色成功提示、断网和真实后端数据库错误的红色提示、失败保留输入、刷新后恢复已存 ALT，以及鼠标拖选文本。390px 手机前台成功加载已上传图片，验证了人工 ALT 与空 ALT。
- 独立 D1／R2 集成测试覆盖单张、9 张和 20 张上传、拒绝伪造格式、主图顺序、图片删除、ALT 精确匹配和逐图隔离、历史图片别名与历史文案、商品 SEO 和失败清理。
- 历史已上架商品用独立测试数据库验证。原 PNG 仍返回相同字节和 `image/png`，商品页继续显示原路径和已有 ALT。正式站仍待发布后复核。
- 生产站写入和发布待确认。回滚可切回上一版 Worker，已写入的图片和 ALT 数据仍保存在 R2／D1。
