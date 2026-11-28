# Phase 2 数据基线

2026-11-28，Asia/Shanghai。只读查询正式站 `jersey-catalog-db`。

- GitHub 现行提交 `9a9180eed8039ba2aa6d216062f7e0cace741281`。开发分支 `feat/catalog-collections` 从内容相同的本地提交 `e6440f74c60fd63cec9233ee7bfab6c12d635be7` 建立。
- 最新生产迁移 `0060_product_editor_fields.sql`。
- D1 恢复点 `0000075a-00000000-00005131-e3f5b81079f1dd6c4aef56780cc52963`。

| 指标 | 迁移前正式库 |
| --- | ---: |
| 商品总数 | 1 |
| 分类总数 | 0 |
| 商品分类关联 | 0 |
| 上架商品 | 1 |
| 导入发布记录 | 0 |
| 相册图片引用 | 10 |
| 商品主图引用 | 1 |

现有商品链接为 [Argentina 2026 Home Player Version Football Jersey](https://www.fxfsource.com/products/argentina-2026-home-player-version-football-jersey)。正式库没有现行分类 slug。本地验收会另建历史分类和多分类关系，检查迁移前后计数一致，并保留原商品链接。本次生产查询均为只读。
