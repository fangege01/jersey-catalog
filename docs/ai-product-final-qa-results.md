# 第三阶段最终质量修复 · 五款真实商品验收

以下结果来自最终质量修复版在隔离环境恢复的原任务。评分只对应实际保存的内容。

五个原任务共记录 129 次模型调用，其中包含前次失败请求。API 返回的输入用量合计 126,105 Token，输出 32,200 Token；36 次调用没有返回用量。各商品的任务历时包含等待恢复余额的时间，模型累计耗时单独列出。

| 商品 | 第三阶段标题 | 标题 / 描述 | 参考图 ALT | 商业核验 |
| --- | --- | --- | --- | --- |
| 主场 | Argentina 2026 Home Player Version Football Shirt – Blue and White Vertical Stripes | 无 / 无 | 6/8 | 通过 |
| 客场 | 2026 Argentina Away Player Version Short-Sleeve Jersey in Black Swirl Print | 80 / 无 | 9/9 | 通过 |
| 特别版 02 | Argentina 2026 Special Edition 02 Player Version Shirt – Blue and White Chevron | 85 / 62 | 11/11 | 通过 |
| 守门员 | Goalkeeper Player Version 2026 Argentina Shirt – Blue and White Geometric Print | 59 / 66 | 10/11 | 通过 |
| 赛前训练衫 | Argentina 2026 Player Version Pre-Match Shirt – Blue and White Sunburst | 81 / 81 | 9/9 | 通过 |

## 主场

[来源](https://www.jerseys.cc/product.php?slug=2025-2026-player-version-argentina-home-jersey-1-1-thai-quality) · [隔离草稿](https://fxf-ai-workflow-qa.fxf-isolated-edge-20261129.workers.dev/admin/imports?job=045a52f2-f591-4a73-93b6-1d64f96a76f0)

- 来源标题 · 2025/2026 Player Version Argentina Home Jersey AAA fan-grade
- 修复前标题 · Argentina Home Player Version Football Jersey 2025/2026 – Light Blue and White Vertical Stripes
- 第三阶段标题 · Argentina 2026 Home Player Version Football Shirt – Blue and White Vertical Stripes
- SEO Title · Argentina 2026 Player Version Home Jersey – White and Light Blue Stripes with Shield Crest
- Meta Description · 2025/2026 Player Version Argentina Home Jersey in short sleeve, featuring white and light blue vertical stripes, a shield-shaped national crest with gold stars, gold adidas performance logo, and gold shoulder stripes.
- Slug · argentina-2026-home-player-version-blue-and-white-vertical-stripes-shirt-3
- 采集正文块 · 11。与修复前正文一致，来源图片顺序一致。
- 提示词 · fxf-editorial-3.1。模型 · deepseek-flash。
- 任务历时 1556 秒，模型累计 61.4 秒，调用 24 次，生成 3 版。
- 输入 Token 21930，输出 Token 6197，缺用量字段 5 次。第二轮无用量记录。
- 请求上限 text 2300、text 4600、text 1300、text 4400、text 1800、vision 550。 thinking disabled，JSON 对象，温度使用服务默认，单次超时 22 秒。
- 评分 · 无 / 无。异常 · 草稿 JSON 缺少有效的标题或介绍对象，已安排一次结构修复。；Title omits the shield-shaped national crest with gold stars, which is the most distinctive confirmed feature (i1, i5) and is used in the meta description; consider whether omission is intentional given identical neighbor patterns.；Intro asserts a subjective 'standout element' judgment not derived from evidence; i1 only states crest position, not that it is the standout feature.；'Balancing the crest' is an unsupported interpretive claim; i1 only confirms logo position on right chest.；Cuff edge finish differs: front view describes plain edges, back view describes plain white ends；Neckline trim color differs: front view describes dark trim, back view describes yellow trim；Sleeve close-up describes blue vertical panel and partial crest on sleeve, not corroborated by front or back views；来源图片识别不完整。；部分内容保存为安全草稿，原审核仅适用于修正前版本。

### 三方向标题候选

- design · Argentina 2026 Home Player Version Jersey With Blue and White Vertical Stripes · title、i1、i2、i5 · 通过程序检查
- identity-seo · 2026 Argentina Home Player Version Jersey in Blue and White Vertical Stripes · title、i1、i2、i4 · 通过程序检查
- search · Blue and White Vertical Stripes Argentina 2026 Home Player Version Jersey · title、i1、i2、i5 · 通过程序检查

### 审核版本

- 第 1 版 · 69 / 69 · Identity evidence gives the season as 2025/2026 (s1); the title states only 2026, which narrows the sourced season and may misstate the product year.、Sourced season is 2025-2026 (s1); the draft drops 2025, so the stated season does not match the confirmed spec.、Cuff edge finish differs: front view describes plain edges, back view describes plain white ends、Neckline trim color differs: front view describes dark trim, back view describes yellow trim、Sleeve close-up describes blue vertical panel and partial crest on sleeve, not corroborated by front or back views、来源图片识别不完整。
- 第 2 版 · 69 / 69 · Misses confirmed visual identity features (shield crest with three stars, gold adidas logo, gold shoulder stripes) and is nearly indistinguishable from many listed neighbor titles, reducing distinctiveness.、Calls the shoulder stripes the 'signature detail' without evidentiary support; i6 confirms the stripes but no evidence designates them as the signature feature, implying unverified editorial judgment.、Accurate per i2, but side panels are not mentioned in the intro; minor coverage gap, not a factual error.、Cuff edge finish differs: front view describes plain edges, back view describes plain white ends、Neckline trim color differs: front view describes dark trim, back view describes yellow trim、Sleeve close-up describes blue vertical panel and partial crest on sleeve, not corroborated by front or back views、来源图片识别不完整。
- 第 3 版 · 69 / 69 · Title omits the shield-shaped national crest with gold stars, which is the most distinctive confirmed feature (i1, i5) and is used in the meta description; consider whether omission is intentional given identical neighbor patterns.、Intro asserts a subjective 'standout element' judgment not derived from evidence; i1 only states crest position, not that it is the standout feature.、'Balancing the crest' is an unsupported interpretive claim; i1 only confirms logo position on right chest.、Cuff edge finish differs: front view describes plain edges, back view describes plain white ends、Neckline trim color differs: front view describes dark trim, back view describes yellow trim、Sleeve close-up describes blue vertical panel and partial crest on sleeve, not corroborated by front or back views、来源图片识别不完整。

### 商品事实档案

- source · The jersey is identified as the 2025/2026 Player Version Argentina Home Jersey. · title、s1、s2
- source · It is a short-sleeve jersey in the national teams football jersey category. · s3、s4、s5
- image · The front and back show white and light blue vertical stripes. · i1、i2
- image · The front chest carries a shield-shaped national crest with gold stars above it on the left chest and a gold adidas performance logo on the right chest. · i1
- image · Gold stripes run along the shoulder seams. · i1、i6
- image · The back shows light blue side panels. · i2
- image · The crest close-up shows a gold shield with AFA lettering, a light blue and white stripe band, a laurel wreath, and three gold stars above. · i5
- image · A blue textured fabric panel carries printed HEAT.RDY text. · i8
- conflict · Cuff edge finish differs: front view describes plain edges, back view describes plain white ends ·
- conflict · Neckline trim color differs: front view describes dark trim, back view describes yellow trim ·
- conflict · Sleeve close-up describes blue vertical panel and partial crest on sleeve, not corroborated by front or back views ·
- unknown · Fabric composition not stated ·
- unknown · Fit not stated ·
- unknown · Crest star count beyond three not confirmed ·
- unknown · Number and name personalization not confirmed ·

### 最终质量修复后完整英文描述

## Product Introduction

This Argentina 2026 Home Player Version football shirt features blue and white vertical stripes.

## Design Details

- Gold stripes run along the shoulder seams.
- Light blue side panels appear on the back.
- The crest close-up shows a gold shield with AFA lettering, a light blue and white stripe band, a laurel wreath, and three gold stars above.
- A blue textured fabric panel carries printed HEAT.RDY text.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

### 修复前完整英文描述

## Product Introduction

The 2025/2026 Argentina home player version football jersey is a short-sleeved national team shirt in white and light blue, built around alternating vertical stripes on the front and back. Its signature detail is the shield-shaped AFA crest on the chest, ringed in gold with laurel branches, light blue and white stripes, and three gold stars above.

## Design Details

- Gold stripes run along the top of the shoulders over white upper shoulder areas, with raglan-style seams visible at the back.
- The ribbed collar carries gold trim along the neckline, and a thin yellow trim line sits at the back neckline.
- Short sleeve cuffs are light blue with gold trim.
- Curved light blue side panels run along the sides and lower back, bordering white side panels.
- A gold three-bar logo is placed on the right chest, embroidered on the white central stripe.
- A white HEAT.RDY wordmark is printed centered on the blue knit.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

### 逐图 ALT 与设计证据

- i1 · Front view of a white and light-blue striped jersey displayed on a black mannequin against a metal grid background · front · white and light blue · vertical stripes · Gold-trimmed details and a national crest on the chest
- i2 · Back view of a white and light blue vertically striped short-sleeve jersey on a black mannequin · back · white and light blue · vertical stripes · short-sleeve jersey displayed on a black mannequin torso
- i3 · 视觉模型返回的 ALT 超过 180 字符。
- i4 · Close-up of a white and blue striped shirt with a gold Adidas logo · crest · white and blue · vertical stripes · gold Adidas logo · HTTP 402
- i5 · Close-up of an Argentina-style crest with three gold stars on a white and light blue vertically striped jersey. · crest · white, light blue, gold · vertical stripes · close-up of a crest on a striped jersey · HTTP 402
- i6 · Close-up of a white jersey sleeve with three gold shoulder stripes and a blue side panel, set against a black grid. · sleeve · white with blue and gold accents · solid with stripes and a crest · Close-up of a jersey sleeve showing a textured white fabric, three gold stripes on the shoulder, a blue vertical panel, and a partial gold crest. · HTTP 402
- i7 · 视觉 ALT 含非英文或受限表达。 · HTTP 402
- i8 · Close-up of blue textured sportswear fabric with printed HEAT.RDY text · fabric · blue · textured knit with white side panels · Printed 'HEAT.RDY' text on a blue textured fabric panel with white edges and visible stitching near the bottom. · HTTP 402

### 已拦截的未核准正文

The 2025/2026 Player Version Argentina Home Jersey is a short-sleeve football jersey identified by white and light blue vertical stripes across the front and back. Its standout element is the shield-shaped national crest with gold stars above, positioned on the left chest.

- A gold adidas performance logo sits on the right chest, balancing the crest.
- Gold stripes run along the shoulder seams.
- Light blue side panels appear on the back.
- The crest close-up shows a gold shield with AFA lettering, a light blue and white stripe band, a laurel wreath, and three gold stars above.
- A blue textured fabric panel carries printed HEAT.RDY text.

## 客场

[来源](https://www.jerseys.cc/product.php?slug=2026-player-version-argentina-away-jersey-1-1-thai-quality) · [隔离草稿](https://fxf-ai-workflow-qa.fxf-isolated-edge-20261129.workers.dev/admin/imports?job=7b50acbf-f179-40f0-9703-308ababa7e84)

- 来源标题 · 2026 Player Version Argentina Away Jersey 1:1 Thai Quality
- 修复前标题 · Argentina 2026 Away Player Version Football Shirt – Swirl Print
- 第三阶段标题 · 2026 Argentina Away Player Version Short-Sleeve Jersey in Black Swirl Print
- SEO Title · Argentina 2026 Away Player Version Shirt – Black Swirling Print, AFA Crest
- Meta Description · Argentina 2026 away player version jersey in black with an all-over swirling flame-like print, short sleeves, white-trimmed collar and cuffs, and an AFA crest with three stars.
- Slug · 2026-argentina-away-player-version-short-sleeve-jersey-in-black-swirl-print
- 采集正文块 · 13。与修复前正文一致，来源图片顺序一致。
- 提示词 · fxf-editorial-3.1。模型 · deepseek-flash。
- 任务历时 1520 秒，模型累计 56.6 秒，调用 23 次，生成 3 版。
- 输入 Token 24526，输出 Token 5501，缺用量字段 6 次。第二轮无用量记录。
- 请求上限 text 2300、text 4600、text 4400、text 1800、vision 550。 thinking disabled，JSON 对象，温度使用服务默认，单次超时 22 秒。
- 评分 · 80 / 无。异常 · 文案将存在冲突的图片观察写成确定事实。；States crew collar as fact while the evidence explicitly records a conflict: i4 describes a V-neck with white trim against i1/i2/i3/i6 crew neck. The draft should either flag the uncertainty or avoid asserting a single collar type.；'Across the sleeves' is not supported by the cited evidence; i1/i2 show front/back pattern and sleeves with trim, while i4/i6 note pattern on shoulder. The sleeve-wide print claim overstates the image evidence.；Collar: i1/i2/i3/i6 describe a crew neck with light trim; i4 describes a V-neck with white trim.；Main accent color: i1 and i6 describe purple accents; i3, i4 and i5 describe blue accents.；Crest placement: i1 and i3 place the shield crest on the wearer's right chest; i3 separately places a logo on the right chest, and i4/i6 describe a trefoil logo on the chest, so chest logo/crest side is inconsistent.；Shoulder detail: i3 describes white piping along shoulder seams; i6/i7 describe three white stripes along the shoulder; i4 describes the swirl pattern extending onto the shoulder.；视觉冲突 collar（i1、i3、i4、i6）。；部分内容保存为安全草稿，原审核仅适用于修正前版本。

### 三方向标题候选

- identity-seo · Argentina 2026 Away Player Version Jersey With Three-Star AFA Crest · title、i5、i8 · 通过程序检查
- search · 2026 Argentina Away Player Version Short-Sleeve Jersey in Black Swirl Print · title、i1、i2 · 通过程序检查
- design · Black Jersey With Swirling Flame-Like Print and White-Trimmed Collar and Cuffs · i1、i2、i5、i8 · 商品标题漏掉有来源依据的球队、年份、类型或版本。

### 审核版本

- 第 1 版 · 80 / 69 · Presents an unresolved image conflict (i1/i6 purple vs i3/i4/i5 blue) as consumer-facing copy instead of confirming or omitting; risks misleading color description.、Unsourced jersey wording 'player version' replication is separately unverified; more concretely, the description never mentions the collar despite collar evidence and conflict, leaving a confirmed-but-conflicted spec uncovered.、Collar: i1/i2/i3/i6 describe a crew neck with light trim; i4 describes a V-neck with white trim.、Main accent color: i1 and i6 describe purple accents; i3, i4 and i5 describe blue accents.、Crest placement: i1 and i3 place the shield crest on the wearer's right chest; i3 separately places a logo on the right chest, and i4/i6 describe a trefoil logo on the chest, so chest logo/crest side is inconsistent.、Shoulder detail: i3 describes white piping along shoulder seams; i6/i7 describe three white stripes along the shoulder; i4 describes the swirl pattern extending onto the shoulder.、视觉冲突 collar（i1、i3、i4、i6）。
- 第 2 版 · 69 / 69 · Title omits any mention of the chest crest/AFA badge, a confirmed visual element (i5/i8), reducing identity completeness.、文案将存在冲突的图片观察写成确定事实。、Reviewer-style meta commentary about evidence conflicts should not appear in customer-facing product copy; state supported facts or omit.、'Signature detail' is an unsupported evaluative claim; the images support the pattern's presence, not that it is the design's signature.、'Purple-or-blue' hedge is honest but reads as uncertainty in customer copy; a reviewer should flag that accent color remains unresolved rather than ship hedging language.、Collar: i1/i2/i3/i6 describe a crew neck with light trim; i4 describes a V-neck with white trim.、Main accent color: i1 and i6 describe purple accents; i3, i4 and i5 describe blue accents.、Crest placement: i1 and i3 place the shield crest on the wearer's right chest; i3 separately places a logo on the right chest, and i4/i6 describe a trefoil logo on the chest, so chest logo/crest side is inconsistent.、Shoulder detail: i3 describes white piping along shoulder seams; i6/i7 describe three white stripes along the shoulder; i4 describes the swirl pattern extending onto the shoulder.、视觉冲突 collar（i1、i3、i4、i6）。
- 第 3 版 · 80 / 69 · 文案将存在冲突的图片观察写成确定事实。、States crew collar as fact while the evidence explicitly records a conflict: i4 describes a V-neck with white trim against i1/i2/i3/i6 crew neck. The draft should either flag the uncertainty or avoid asserting a single collar type.、'Across the sleeves' is not supported by the cited evidence; i1/i2 show front/back pattern and sleeves with trim, while i4/i6 note pattern on shoulder. The sleeve-wide print claim overstates the image evidence.、Collar: i1/i2/i3/i6 describe a crew neck with light trim; i4 describes a V-neck with white trim.、Main accent color: i1 and i6 describe purple accents; i3, i4 and i5 describe blue accents.、Crest placement: i1 and i3 place the shield crest on the wearer's right chest; i3 separately places a logo on the right chest, and i4/i6 describe a trefoil logo on the chest, so chest logo/crest side is inconsistent.、Shoulder detail: i3 describes white piping along shoulder seams; i6/i7 describe three white stripes along the shoulder; i4 describes the swirl pattern extending onto the shoulder.、视觉冲突 collar（i1、i3、i4、i6）。

### 标题审核依据

- 17 分 · Team, year, version and kit type (Argentina, 2026, Player Version, Away) are correctly identified from the title evidence and confirmed by s1/s2.
- 20 分 · 'Black Swirl Print' accurately reflects the dominant visual from i1/i2/i3 (black base, all-over swirling flame-like line pattern).
- 15 分 · The swirl print distinguishes this from the home, pre-match, goalkeeper and special-edition neighbours in the list, though 'Player Version' and 'Jersey' phrasing is shared across many neighbours.
- 12 分 · Includes team, year, version, kit type and key visual; however 'Short-Sleeve' and 'Jersey' are somewhat redundant with each other and no crest or colour accent cues used.
- 8 分 · Reads naturally, though the stacking of 'Player Version Short-Sleeve Jersey in Black Swirl Print' is slightly dense.
- 8 分 · Covers identity and primary visual attribute; the accent colour ambiguity (purple vs blue, conflicting in evidence) is reasonably omitted, and no unsupported claims are introduced.

### 商品事实档案

- source · The jersey is an Argentina away jersey for the 2026 season. · title、s1、s5
- source · The jersey is short sleeve. · s3
- image · The main body color is black, with white and either purple or blue accents. · i1、i3、i6
- image · The front and back feature an all-over swirling, flame-like line pattern. · i1、i2、i3
- image · The collar is a crew neck with light or white trim. · i1、i2、i3、i6
- image · The sleeve cuffs have white trim. · i1、i2、i6、i7
- image · The shoulders carry white striping or piping. · i3、i6、i7
- image · A shield-shaped crest with stars above and lettering inside appears on the chest. · i1、i3、i5、i8
- image · The crest contains the letters AFA with three stars above. · i5、i8
- image · A trefoil logo appears on the upper chest. · i4、i6、i8
- image · A small rectangular tag is near the lower side seam. · i1
- image · White CLIMACOOL+ text appears on the side over the graphic pattern. · i9
- conflict · Collar: i1/i2/i3/i6 describe a crew neck with light trim; i4 describes a V-neck with white trim. ·
- conflict · Main accent color: i1 and i6 describe purple accents; i3, i4 and i5 describe blue accents. ·
- conflict · Crest placement: i1 and i3 place the shield crest on the wearer's right chest; i3 separately places a logo on the right chest, and i4/i6 describe a trefoil logo on the chest, so chest logo/crest side is inconsistent. ·
- conflict · Shoulder detail: i3 describes white piping along shoulder seams; i6/i7 describe three white stripes along the shoulder; i4 describes the swirl pattern extending onto the shoulder. ·
- unknown · Fabric composition is not supported. ·
- unknown · Official licensing/authenticity is not supported. ·
- unknown · Age group, stock, price, discounts, customization and shipping are not provided. ·
- unknown · Source SKU is not provided. ·
- unknown · Player-version replication claim in d1 is not verifiable from the evidence. ·

### 最终质量修复后完整英文描述

## Product Introduction

The 2026 Argentina away player version jersey is a short-sleeve shirt on a black base, finished with white and accent-colored detailing and an all-over swirling, flame-like line pattern. The chest carries a shield-shaped crest with three stars above the AFA lettering.

## Design Details

- Shoulder detailing is presented as white striping along the shoulder line.
- A trefoil logo sits on the upper chest, while a stacked trefoil and AFA crest patch appears in the crest artwork.
- White CLIMACOOL+ lettering is printed on the side over the pattern.
- A small rectangular tag is placed near the lower side seam.
- The shirt is cut with short sleeves.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

### 修复前完整英文描述

## Product Introduction

The Argentina 2026 Away Player Version jersey is a short-sleeve national team shirt in black, covered in abstract swirling line graphics in purple, blue and white. Its signature detail is the shield-shaped AFA crest with three stars above and laurel branches below, set on the black ground with looping motifs around it.

## Design Details

- The back continues the abstract swirling pattern down the sides and lower back, with a white band around the neckline and white trim at the short sleeve ends.
- On the chest close-up, blue and white looping line motifs run across the black background, and part of a blue crescent design appears on the shoulder area.
- A rectangular black patch with a white border and a central vertical divider shows a white trefoil logo on the upper half and the AFA shield with three stars on the lower half.
- Near the lower side and hem, a small white CLIMACOOL+ wordmark is printed among curved purple and white lines sweeping toward the side seam.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

### 逐图 ALT 与设计证据

- i1 · Front view of a black short-sleeve jersey with purple and white swirling patterns, shown on a mannequin. · front · black, purple, white · all-over swirling flame-like line pattern · short-sleeve jersey displayed on a black mannequin torso, with white-trimmed collar and cuffs · HTTP 402
- i2 · Back view of a black short-sleeve top with purple and white swirling flame graphics and white-trimmed sleeves. · back · black with purple and white accents · swirling flame-like graphics · short-sleeve top displayed on a mannequin against a metal grid · HTTP 402
- i3 · Upper-front view of a black jersey with blue and white swirling patterns, white-trimmed collar, a crest on the left chest and a logo on the right chest. · upper-front · black with blue and white accents · swirling abstract waves · black crew-neck jersey on a mannequin, white collar trim, crest at left chest, logo at right chest · HTTP 402
- i4 · Close-up upper-front view of a black jersey with blue and white swirling patterns and a white Adidas trefoil on the chest. · upper-front · black, blue, white · abstract swirling graphic print · white Adidas trefoil logo on the chest, white V-neck collar, white band at the sleeve edge · HTTP 402
- i5 · Close-up of a black shirt with a blue and white crest and swirling patterns · crest · black, blue, white · abstract wavy swirls · Close-up of a crest with three stars above a shield containing the letters AFA, surrounded by blue and white flame-like patterns on a black background. · HTTP 402
- i6 · Upper-front close-up of a black jersey with purple swirls showing a white trefoil logo and striped shoulder · upper-front · black, purple, white · swirling abstract line pattern · close-up of shoulder, sleeve and upper chest on a mannequin · HTTP 402
- i7 · Close-up of a black sleeve showing blue swirling lines, white shoulder stripes and a white-tipped cuff. · sleeve · Black with blue and white accents · Abstract swirling line pattern · White striped shoulder trim and ribbed cuff
- i8 · Close-up of a black jersey fabric showing a rectangular Adidas Trefoil and AFA crest patch, with blue and white flame-like graphics. · crest · black, blue, white · abstract flame-like graphics · Rectangular woven patch combining the Adidas Trefoil logo above the AFA crest, applied to black textured fabric with blue and white swirls.
- i9 · Close-up side view of a black jersey with purple and white curved patterns and 'CLIMACOOL+' text printed on it. · side · black with purple and white accents · curved, swooping graphic design · White 'CLIMACOOL+' text printed over a graphic pattern.

### 已拦截的未核准正文

The 2026 Argentina away player version jersey is a short-sleeve shirt on a black base, finished with white and accent-colored detailing and an all-over swirling, flame-like line pattern. The chest carries a shield-shaped crest with three stars above the AFA lettering.

- The swirling line print runs across the front, back and sleeves, giving the shirt its continuous flame-like graphic.
- The crew collar and sleeve cuffs are edged with white trim.
- Shoulder detailing is presented as white striping along the shoulder line.
- A trefoil logo sits on the upper chest, while a stacked trefoil and AFA crest patch appears in the crest artwork.
- White CLIMACOOL+ lettering is printed on the side over the pattern.
- A small rectangular tag is placed near the lower side seam.
- The shirt is cut with short sleeves.

## 特别版 02

[来源](https://www.jerseys.cc/product.php?slug=2026-player-version-argentina-special-edition-02-football-shirt-1-1-thai-quality) · [隔离草稿](https://fxf-ai-workflow-qa.fxf-isolated-edge-20261129.workers.dev/admin/imports?job=461d58ac-adfc-4c93-8917-41bb482deb16)

- 来源标题 · 2026 Player Version Argentina Special Edition 02 Football Shirt 1:1 Thai Quality
- 修复前标题 · Argentina 2026 Special Edition 02 Player Version Football Shirt
- 第三阶段标题 · Argentina 2026 Special Edition 02 Player Version Shirt – Blue and White Chevron
- SEO Title · Argentina 2026 Special Edition 02 Player Shirt
- Meta Description · Argentina 2026 Special Edition 02 player-version shirt in blue with a light-blue and white chevron band, V-neck collar, and light-blue trim on collar and cuffs.
- Slug · argentina-2026-special-edition-02-player-version-shirt-blue-and-white-chevron
- 采集正文块 · 14。与修复前正文一致，来源图片顺序一致。
- 提示词 · fxf-editorial-3.1。模型 · deepseek-flash。
- 任务历时 1350 秒，模型累计 69.2 秒，调用 31 次，生成 3 版。
- 输入 Token 29454，输出 Token 6775，缺用量字段 11 次。第二轮无用量记录。
- 请求上限 text 2300、text 4600、text 4400、text 1300、vision 550。 thinking disabled，JSON 对象，温度使用服务默认，单次超时 22 秒。
- 评分 · 85 / 62。异常 · DeepSeek HTTP 200：模型正文不是可解析的 JSON 对象。；Front views disagree on chest pattern: chevron band (i1, i3, i4, i5) versus horizontal stripes on chest and shoulders with solid lower body (i8)；Crest descriptions differ in placement and appearance: crest on left chest with stars above (i1, i3, i4, i5, i7, i9) versus a gold three-bar mark on left chest (i8)；Cuff and sleeve-end trim described across views but differs in placement wording, including sleeve-top stripe (i9) versus cuff-only trim (i1, i3, i4, i5, i8)；Hem tag descriptions differ: white tag with Germany-related text and adidas logo (i11) versus jacquard CLIMACOOL lettering with woven label (i10)

### 三方向标题候选

- design · Argentina 2026 Special Edition 02 Player Version Shirt – Blue and White Chevron · title、i1、i3、i5、s2 · 通过程序检查
- identity-seo · Argentina 2026 Special Edition 02 Player Version Football Shirt – Blue and White Chevron · title、i1、i3、i5、s1、s2 · 通过程序检查
- search · Argentina 2026 Player Version Special Edition 02 Short-Sleeve Jersey – Blue and White Chevron · title、i1、i3、i5、s2、s3 · 通过程序检查

### 审核版本

- 第 1 版 · 69 / 67 · The title name asserts a chevron front as definitive, but i8 contradicts this with horizontal stripes on chest and shoulders and a solid lower body; the conflict is unresolved, so the name overstates one evidence view.、i8 describes a gold three-bar mark on the left chest, conflicting with i1 and i6 placing the logo on the right chest; the description presents right-chest placement as settled without noting the conflict.、i8 shows horizontal stripes across chest and shoulders with a solid blue lower body, not a chevron band; the intro states the chevron design as fact despite the unresolved conflict.、Front views disagree on chest pattern: chevron band (i1, i3, i4, i5) versus horizontal stripes on chest and shoulders with solid lower body (i8)、Crest descriptions differ in placement and appearance: crest on left chest with stars above (i1, i3, i4, i5, i7, i9) versus a gold three-bar mark on left chest (i8)、Cuff and sleeve-end trim described across views but differs in placement wording, including sleeve-top stripe (i9) versus cuff-only trim (i1, i3, i4, i5, i8)、Hem tag descriptions differ: white tag with Germany-related text and adidas logo (i11) versus jacquard CLIMACOOL lettering with woven label (i10)
- 第 2 版 · 73 / 69 · The chevron chest pattern is contradicted by evidence i8, which shows horizontal stripes on chest and shoulders with a solid lower body; the draft states chevron as confirmed without resolving the conflict.、Hem tag evidence conflicts: i1/i4 describe a small white tab, while i10/i11 mention jacquard CLIMACOOL lettering and Germany-related text with adidas logo; presenting only the white tag as fact omits the unresolved conflict.、Front views disagree on chest pattern: chevron band (i1, i3, i4, i5) versus horizontal stripes on chest and shoulders with solid lower body (i8)、Crest descriptions differ in placement and appearance: crest on left chest with stars above (i1, i3, i4, i5, i7, i9) versus a gold three-bar mark on left chest (i8)、Cuff and sleeve-end trim described across views but differs in placement wording, including sleeve-top stripe (i9) versus cuff-only trim (i1, i3, i4, i5, i8)、Hem tag descriptions differ: white tag with Germany-related text and adidas logo (i11) versus jacquard CLIMACOOL lettering with woven label (i10)
- 第 3 版 · 85 / 62 · Front views disagree on chest pattern: chevron band (i1, i3, i4, i5) versus horizontal stripes on chest and shoulders with solid lower body (i8)、Crest descriptions differ in placement and appearance: crest on left chest with stars above (i1, i3, i4, i5, i7, i9) versus a gold three-bar mark on left chest (i8)、Cuff and sleeve-end trim described across views but differs in placement wording, including sleeve-top stripe (i9) versus cuff-only trim (i1, i3, i4, i5, i8)、Hem tag descriptions differ: white tag with Germany-related text and adidas logo (i11) versus jacquard CLIMACOOL lettering with woven label (i10)

### 标题审核依据

- 19 分 · Identity is clear and consistent with title evidence: Argentina, 2026, Special Edition 02, Player Version shirt.
- 20 分 · Visual cue is directly supported by i1, i3, and i5, which show a light-blue and white chevron band; naming remains tied to confirmed front imagery.
- 16 分 · The chevron label separates this from listed home, away, goalkeeper, pre-match, and swirl-print neighbors, though conflicts with i8 limit confidence.
- 13 分 · Uses relevant team, year, edition, version, and visual terms without heavy repetition, but does not include short sleeve or shirt type keywords explicitly.
- 9 分 · Reads naturally as a product name with minimal stuffing; phrase order is slightly long but acceptable.
- 8 分 · Covers identity, edition, version, and one visual feature, but omits sleeve length or other confirmed visible detail.

### 描述审核依据

- 12 分 · Core identity and main visual claims are supported by title, s1-s5, and i1-i5, but the draft ignores the unresolved i8 conflict on chest pattern and crest placement, weakening factual reliability.
- 13 分 · Describes the chevron band, V-neck trim, crest, logo, back, sleeve trim, and hem tag, but leans heavily on the disputed front view and omits the blue lower body/color context seen across views.
- 9 分 · Covers front, back, collar, sleeves, crest, logo, and tag, but misses the conflicting evidence and does not address ambiguity on sleeve-top stripe versus cuff-only trim.
- 9 分 · Some phrasing is tailored, but it follows standard catalog patterns and repeats neighbor-style Argentina 2026 player-version language.
- 8 分 · Language is readable and free of hype, but repeated use of light-blue trim and crest wording makes it somewhat repetitive.
- 7 分 · Has intro plus design sections with logical grouping, though it does not disclose evidence uncertainty or conflicting imagery.
- 4 分 · Includes relevant team, year, version, color, and collar terms, but SEO value is limited by lack of differentiation and unresolved visual facts.

### 商品事实档案

- source · The shirt is an Argentina 2026 player-version short-sleeve jersey from the national teams football jersey category. · title、s1、s2、s3、s4、s5
- image · The front is predominantly blue with a wide light-blue and white chevron band across the chest. · i1、i3、i4、i5
- image · The back is solid blue with light-blue trim at the collar and sleeve hems. · i2
- image · The collar is a V-neck with light-blue trim. · i1、i3、i4、i5、i8
- image · The sleeves are short with light-blue trim at the cuffs. · i1、i3、i4、i5、i8
- image · The left chest carries a shield-shaped Argentina crest with gold stars above it. · i1、i4、i5、i7、i9
- image · A gold triangular three-bar logo appears on the right chest. · i1、i6
- image · A small white tag is located near the lower left side hem. · i1、i4
- conflict · Front views disagree on chest pattern: chevron band (i1, i3, i4, i5) versus horizontal stripes on chest and shoulders with solid lower body (i8) ·
- conflict · Crest descriptions differ in placement and appearance: crest on left chest with stars above (i1, i3, i4, i5, i7, i9) versus a gold three-bar mark on left chest (i8) ·
- conflict · Cuff and sleeve-end trim described across views but differs in placement wording, including sleeve-top stripe (i9) versus cuff-only trim (i1, i3, i4, i5, i8) ·
- conflict · Hem tag descriptions differ: white tag with Germany-related text and adidas logo (i11) versus jacquard CLIMACOOL lettering with woven label (i10) ·
- unknown · Exact main color shade not clearly confirmed ·
- unknown · Full back design beyond solid blue and light-blue trim ·
- unknown · Fabric composition ·
- unknown · Fit ·
- unknown · Age groups ·
- unknown · Sizes ·
- unknown · Stock ·
- unknown · Prices ·
- unknown · Discounts ·
- unknown · Customization ·
- unknown · Shipping ·
- unknown · Source SKUs ·

### 最终质量修复后完整英文描述

## Product Introduction

This Argentina 2026 Special Edition 02 player-version jersey is a blue short-sleeve football shirt defined by a wide light-blue and white chevron band across the chest, finished with a light-blue-trimmed V-neck.

## Design Details

- The left chest carries a shield-shaped Argentina crest with gold stars above it, while a gold triangular three-bar logo sits on the right chest.
- The back is solid blue, with light-blue trim around the back neckline and at the sleeve hems.
- Short sleeves end in light-blue cuff trim.
- A small white tag appears near the lower left side hem.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

### 修复前完整英文描述

## Product Introduction

Argentina 2026 Special Edition 02 Player Version Football Shirt.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

### 逐图 ALT 与设计证据

- i1 · Front view of a blue short-sleeve shirt with a light-blue and white chevron chest band and gold chest emblems on a mannequin. · front · blue · chevron · Dark blue short-sleeve shirt with a wide light-blue and white chevron band across the chest, a gold crest on the left chest, and a gold triangular logo on the r · HTTP 402
- i2 · Back view of a blue short-sleeve shirt on a mannequin with light blue collar and cuff trim · back · blue · solid · light blue trim at collar and sleeve hems · HTTP 402
- i3 · Upper-front view of a blue short-sleeve shirt with light blue and white diagonal chest stripes and a small crest on the left chest · upper-front · blue · diagonal chevron stripes on upper chest · short-sleeve V-neck shirt displayed on a black mannequin · HTTP 402
- i4 · Upper-front view of a blue short-sleeve jersey on a mannequin, featuring a diagonal light blue and white chest stripe and a crest on the left chest · upper-front · blue · diagonal stripes across the chest · V-neck collar with light blue trim and short sleeves with light blue cuff trim · HTTP 402
- i5 · Upper-front view of a blue jersey with light blue and white chevron stripes and a crest on the chest. · upper-front · blue · chevron · Light blue, white and dark blue chevron stripes across the chest, worn on a black mannequin against a chain-link fence. · HTTP 402
- i6 · Close-up of a blue and white diagonally striped jersey showing a yellow three-bar logo. · crest · blue, light blue, white, yellow · diagonal stripes · close-up of a yellow three-bar logo on striped fabric · HTTP 402
- i7 · Close-up of a striped jersey showing a gold shield crest with AFA letters and three stars above · crest · light blue, white, navy, gold · diagonal stripes · gold shield crest with AFA lettering and three stars above · HTTP 402
- i8 · Close-up upper-front view of a blue short-sleeved shirt with light blue and white shoulder stripes and a gold mark on the chest, worn by a black mannequin · upper-front · blue, light blue, white, gold · horizontal stripes on the chest and shoulders, solid blue lower body · short-sleeved top with a V-neck collar and light blue trim at the collar and cuffs, displayed on a black mannequin · HTTP 402
- i9 · Close-up of a blue jersey on a mannequin showing the crest and shoulder · crest · blue · checkered and striped · Close-up of the upper-left chest and shoulder on a mannequin, showing a checkered blue block around a crest and a light blue stripe on the sleeve · HTTP 402
- i10 · Close-up of a blue fabric hem showing a woven Adidas label and embossed lettering · hem · blue · solid · Hem with jacquard CLIMACOOL lettering and a woven label · HTTP 402
- i11 · Close-up of the lower hem of a blue garment showing a white printed tag with text and a logo, against a wire mesh background. · hem · blue · solid · A white rectangular tag with black printed text and a logo is attached near the bottom edge of the garment; the fabric shows a fine horizontal ribbed texture. · HTTP 402

### 已拦截的未核准正文

This Argentina 2026 Special Edition 02 player-version jersey is a blue short-sleeve football shirt defined by a wide light-blue and white chevron band across the chest, finished with a light-blue-trimmed V-neck.

- The left chest carries a shield-shaped Argentina crest with gold stars above it, while a gold triangular three-bar logo sits on the right chest.
- The back is solid blue, with light-blue trim around the back neckline and at the sleeve hems.
- Short sleeves end in light-blue cuff trim.
- A small white tag appears near the lower left side hem.

## 守门员

[来源](https://www.jerseys.cc/product.php?slug=2026-player-version-argentina-goalkeeper-football-shirt-1-1-thai-quality) · [隔离草稿](https://fxf-ai-workflow-qa.fxf-isolated-edge-20261129.workers.dev/admin/imports?job=c824fb64-8ed1-4b77-a047-c6528ee72e81)

- 来源标题 · 2026 Player Version Argentina Goalkeeper Football Shirt 1:1 Thai Quality
- 修复前标题 · Argentina 2026 Goalkeeper Player Version Short Sleeve Shirt – Black Geometric Print
- 第三阶段标题 · Goalkeeper Player Version 2026 Argentina Shirt – Blue and White Geometric Print
- SEO Title · Argentina 2026 Goalkeeper Player Version Shirt – Blue and White Geometric Print
- Meta Description · 2026 Argentina goalkeeper player version football shirt in black with light blue accents, short sleeves, and abstract geometric print on the lower front and sleeves.
- Slug · goalkeeper-player-version-2026-argentina-shirt-blue-and-white-geometric-print
- 采集正文块 · 11。与修复前正文一致，来源图片顺序一致。
- 提示词 · fxf-editorial-3.1。模型 · deepseek-flash。
- 任务历时 1565 秒，模型累计 75.1 秒，调用 30 次，生成 3 版。
- 输入 Token 32233，输出 Token 8422，缺用量字段 8 次。第二轮无用量记录。
- 请求上限 text 2300、text 4600、text 1800、text 4400、text 1300、vision 550。 thinking disabled，JSON 对象，温度使用服务默认，单次超时 22 秒。
- 评分 · 59 / 66。异常 · 响应结构：{type,title,description,titleIssues,descriptionIssues}；title=array(6)；description=array(7)。描述审核字段无效：accuracy（要求整数 0–20 和评分理由）、coverage（要求整数 0–15 和评分理由）。；Number of light blue shoulder stripes differs: two (i9) versus three (i10, i1, i3).；Crest shown differs across views: FIFA 2022 badge (i3, i6) versus star-topped AFA-style crest (i1, i8, i10).；Main color described as black in some views (i1, i3) and dark gray in side view (i5).；Sleeve cuff finish differs: light blue edge (i3) versus all-black hem (i10).；来源图片识别不完整。

### 三方向标题候选

- identity-seo · Argentina 2026 Goalkeeper Player Version Football Shirt With Geometric Print · title、i1、i9 · 通过程序检查
- search · Goalkeeper Player Version 2026 Argentina Shirt – Blue and White Geometric Print · title、i1、i9 · 通过程序检查
- design · Blue and White Geometric Print Goalkeeper Shirt: Black Base With Light Blue Shoulder Stripes · i1、i9 · 商品标题漏掉有来源依据的球队、年份、类型或版本。

### 审核版本

- 第 1 版 · 68 / 69 · The evidence describes a predominantly black shirt (i1, i3) with multicolored geometric print, not a blue and white print; the descriptor misrepresents the main color.、Evidence shows conflicting chest crests across views (FIFA 2022 badge in i3/i6 versus star-topped AFA-style crest in i1/i10); presenting the FIFA badge as definitive is not fully supported.、This crest is documented in i8 but the evidence also records a crest conflict across views, so stating it as settled without noting the inconsistency is unsupported.、Number of light blue shoulder stripes differs: two (i9) versus three (i10, i1, i3).、Crest shown differs across views: FIFA 2022 badge (i3, i6) versus star-topped AFA-style crest (i1, i8, i10).、Main color described as black in some views (i1, i3) and dark gray in side view (i5).、Sleeve cuff finish differs: light blue edge (i3) versus all-black hem (i10).、来源图片识别不完整。
- 第 2 版 · 66 / 58 · 商品标题缺少已证实的设计卖点或相应图片证据编号。、Relies only on i2 for pink/teal/grey lower graphics; i1 and i5 describe multicolored/side-panel pattern without confirming these specific colors, and the body color conflict (black vs dark gray, i5) is unaddressed.、Shoulder stripe count is conflicted—two stripes (i9) versus three (i10,i1,i3); stating 'stripes' without resolving count omits a material visual conflict.、Number of light blue shoulder stripes differs: two (i9) versus three (i10, i1, i3).、Crest shown differs across views: FIFA 2022 badge (i3, i6) versus star-topped AFA-style crest (i1, i8, i10).、Main color described as black in some views (i1, i3) and dark gray in side view (i5).、Sleeve cuff finish differs: light blue edge (i3) versus all-black hem (i10).、来源图片识别不完整。
- 第 3 版 · 59 / 66 · Number of light blue shoulder stripes differs: two (i9) versus three (i10, i1, i3).、Crest shown differs across views: FIFA 2022 badge (i3, i6) versus star-topped AFA-style crest (i1, i8, i10).、Main color described as black in some views (i1, i3) and dark gray in side view (i5).、Sleeve cuff finish differs: light blue edge (i3) versus all-black hem (i10).、来源图片识别不完整。

### 标题审核依据

- 16 分 · Includes team, year, goalkeeper type, and player version, but omits short-sleeve jersey status and never resolves the conflicting crest evidence (i3/i6 FIFA 2022 badge versus i1/i8/i10 AFA-style crest).
- 12 分 · 'Blue and White Geometric Print' is only partially supported: i1/i2 describe multicolored pink/teal/grey and light blue accents on a predominantly black body, so leaning on blue-and-white misrepresents the main color facts.
- 9 分 · Generic among the provided neighbors, which already use Blue and White Geometric/Chevron/Swirl Print phrasings for Argentina 2026 player versions, so the title is not distinctive.
- 10 分 · Team, year, goalkeeper, player version, and print cue are present, but no category term such as jersey or shirt appears in the title and it does not address the unresolved crest conflict.
- 7 分 · Readable but the em dash construction and stacked qualifiers ('Goalkeeper Player Version 2026 Argentina') make it slightly awkward.
- 5 分 · Misses short sleeve (s3), jersey type (s4), national teams category (s5), and the resolving detail for the shoulder-stripe count conflict (i9 two versus i1/i3/i10 three).

### 描述审核依据

- 9 分 · Several statements are not definitively supported: the intro asserts black main color while i5 says dark gray, and the drafts omit or sidestep the unresolved crest conflict (i3/i6 FIFA badge versus i1/i8/i10 AFA crest).
- 19 分 · Design bullets accurately render texture, geometric print placement, collar trim, shoulder stripes, 1893 print, raglan seams, sleeve cuffs, three-stripe logo, and side panels with correct evidence IDs i1, i2, i3, i4, i5, i7, i10.
- 8 分 · Covers front, back, collar, shoulders, sleeves, and side panels, but omits the confirmed white shield badge with gold World Cup trophy and FIFA World Champions 2022 text (i3, i6) and the back AFA crest with three stars (i8).
- 11 分 · Language is largely derived from evidence phrasing ('tone-on-tone', 'angular geometric graphics', 'raglan-style seam lines'), yielding limited original expression.
- 8 分 · Mostly fluent, but abrupt fragments like 'Sleeves end in dark cuffs, with patterned fabric above the cuff' and the split front/back framing reduce natural flow.
- 8 分 · Intro plus design bullets is a reasonable structure, but grouping by view (front/back) rather than by component and the unused conflict notes weaken organization.
- 3 分 · Includes team, year, type, version, and print cue, but no use of jersey/category term and no handling of identity ambiguity from the crest conflict.

### 商品事实档案

- source · The shirt is the 2026 Argentina goalkeeper football shirt in player version. · title、d1、s1、s2
- source · It is a short-sleeve jersey in the national teams football jersey category. · s3、s4、s5
- image · The main body color is black with light blue accents. · i1、i3、i10
- image · The front upper body has a subtle tone-on-tone texture, with abstract multicolored geometric print across the lower front and hem. · i1、i2
- image · The back panel has a subtle tone-on-tone wavy texture, with bold angular geometric graphics in pink, teal and grey tones on the lower garment and sleeves. · i2
- image · The collar is a black ribbed crew neck with light blue trim. · i1、i3、i4、i10
- image · Light blue stripes run along the shoulders. · i1、i3、i10
- image · The upper back carries a small '1893' print below the collar. · i2、i4
- image · Sleeves end in dark cuffs with patterned fabric above. · i2、i3、i5
- image · Raglan-style seam lines are visible on the upper back. · i2
- image · A white three-stripe logo is printed on the right chest. · i1、i3、i7
- image · A white shield badge with gold World Cup trophy and FIFA World Champions 2022 text appears on the chest. · i3、i6
- image · A shield-shaped crest with three stars and AFA lettering appears on the back. · i8
- image · Side panels show an abstract geometric pattern running down the side and sleeve. · i5
- conflict · Number of light blue shoulder stripes differs: two (i9) versus three (i10, i1, i3). ·
- conflict · Crest shown differs across views: FIFA 2022 badge (i3, i6) versus star-topped AFA-style crest (i1, i8, i10). ·
- conflict · Main color described as black in some views (i1, i3) and dark gray in side view (i5). ·
- conflict · Sleeve cuff finish differs: light blue edge (i3) versus all-black hem (i10). ·
- unknown · Fabric composition not stated. ·
- unknown · Fit and sizing not stated. ·
- unknown · Front main crest on the 2026 player version not definitively resolved. ·
- unknown · Back main crest not shown. ·
- unknown · Sponsor marks not confirmed. ·

### 最终质量修复后完整英文描述

## Product Introduction

The 2026 Argentina goalkeeper player version football shirt is a short-sleeve jersey in black with light blue accents. Its signature detail is an abstract multicolored geometric print across the lower front, echoed by angular graphics on the lower back and sleeves.

## Design Details

- The front upper body carries a subtle tone-on-tone texture, with the geometric print concentrated toward the hem.
- The back panel shows a tone-on-tone wavy texture, and the lower back and sleeves feature bold angular geometric graphics in pink, teal, and grey tones.
- A ribbed black crew neck is finished with light blue trim, and light blue stripes run along the shoulders.
- On the upper back, a small '1893' print sits below the collar, and raglan-style seam lines are visible.
- Sleeves end in dark cuffs, with patterned fabric above the cuff.
- A white three-stripe logo is printed on the right chest, and side panels continue the abstract geometric pattern down the side and sleeve.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

### 修复前完整英文描述

## Product Introduction

The Argentina 2026 goalkeeper player version football shirt is a short sleeve jersey in black. On the chest, a white FIFA World Champions badge sits centrally with three stars above it, flanked by a white Adidas logo on the upper right and an AFA crest on the upper left. The front is defined by dark geometric shapes in pink, teal and blue across the lower body and side panels.

## Design Details

- The back is black, with light blue '1893' printed on the upper back below the collar.
- A round ribbed black collar tops the shirt, and two light blue stripes run along the top of the shoulders.
- The short sleeves end at the hem; the shoulder and sleeve-edge finish is described inconsistently in the source imagery and is left unconfirmed.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

### 逐图 ALT 与设计证据

- i1 · Front view of a black short-sleeved jersey on a mannequin with light blue shoulder stripes and a white chest badge · front · Mainly black with light blue accents and multicolored print at hem · Solid upper body with textured tone-on-tone pattern; abstract geometric print on lower section · Mannequin torso display, black base with light blue shoulder stripes, woven chest crests and printed lower pattern · HTTP 402
- i2 · Back view of a black short-sleeved top displayed on a mannequin, showing '1893' below the collar and patterned sleeves. · back · The shirt is predominantly black with dark patterned sleeves and a multi-colored · The back panel has a subtle tone-on-tone wavy or rippled texture, while the sleeves and lower garmen · A small '1893' text is printed near the back collar. The lower garment has bold angular geometric graphics in pink, teal and grey tones. · HTTP 402
- i3 · Upper-front view of a black jersey on a mannequin with light blue shoulder stripes and a white FIFA 2022 badge · upper-front · black · subtle tonal vertical jacquard-like texture · light blue shoulder stripes and sleeve trim · HTTP 402
- i4 · Back view of a black shirt showing light blue 1893 below the collar · back · black with light blue accents · solid with subtle textured knit · light blue 1893 printed below the collar · HTTP 402
- i5 · Side view of a dark gray top showing an abstract patterned side panel, sleeve and partial white crest. · side · dark gray with multicolor accents · abstract geometric · Side profile of a dark gray short-sleeved top on a mannequin, with an abstract geometric pattern panel running down the side and the sleeve, and a partially vis · HTTP 402
- i6 · Close-up crest view of a dark garment showing a gold FIFA World Champions 2022 badge and part of a crest at right · crest · black · solid · gold and white FIFA World Champions 2022 badge on dark fabric · HTTP 402
- i7 · Close-up front view of a black garment showing a white three-stripe mountain-style logo · crest · black · solid · close-up of a white three-bar logo on a black textured surface
- i8 · Close-up of the back of a black shirt showing a shield crest with three stars and light blue stripes · crest · black · solid · Close-up of a black shirt back showing a shield-shaped crest with three stars above it, light blue stripes at the top of the crest, and letters inside; a pale g
- i9 · Side view close-up of a black textured shirt with light blue shoulder stripes and a partially visible white logo · side · black and light blue · striped · Close-up of the shoulder and sleeve showing light blue shoulder stripes against a black textured fabric with a subtle tonal weave pattern; part of a white logo
- i10 · Upper-front view of a black short-sleeved shirt with light blue shoulder stripes and a partial white crest on the chest · upper-front · black and light blue · solid with shoulder stripes · Three light blue stripes run along the shoulder and upper sleeve of a black short-sleeved shirt displayed on a mannequin. A partial white crest is visible at th · HTTP 402
- i11 · 视觉 ALT 含非英文或受限表达。 · HTTP 402

### 已拦截的未核准正文

The 2026 Argentina goalkeeper player version football shirt is a short-sleeve jersey in black with light blue accents. Its signature detail is an abstract multicolored geometric print across the lower front, echoed by angular graphics on the lower back and sleeves.

- The front upper body carries a subtle tone-on-tone texture, with the geometric print concentrated toward the hem.
- The back panel shows a tone-on-tone wavy texture, and the lower back and sleeves feature bold angular geometric graphics in pink, teal, and grey tones.
- A ribbed black crew neck is finished with light blue trim, and light blue stripes run along the shoulders.
- On the upper back, a small '1893' print sits below the collar, and raglan-style seam lines are visible.
- Sleeves end in dark cuffs, with patterned fabric above the cuff.
- A white three-stripe logo is printed on the right chest, and side panels continue the abstract geometric pattern down the side and sleeve.

## 赛前训练衫

[来源](https://www.jerseys.cc/product.php?slug=2026-player-version-argentina-pre-match-gear-football-shirt-1-1-thai-quality) · [隔离草稿](https://fxf-ai-workflow-qa.fxf-isolated-edge-20261129.workers.dev/admin/imports?job=cd39b0e2-a3fa-4ccb-b1bb-e7571eeac7b4)

- 来源标题 · 2026 Player Version Argentina Pre-Match Gear Football Shirt 1:1 Thai Quality
- 修复前标题 · Argentina 2026 Player Version Pre-Match Shirt – Blue and White Sunburst
- 第三阶段标题 · Argentina 2026 Player Version Pre-Match Shirt – Blue and White Sunburst
- SEO Title · Argentina 2026 Pre-Match Player Version Football Shirt – Light Blue Sunburst
- Meta Description · Argentina 2026 Player Version pre-match football shirt in short sleeves, with a light blue and white front and a large white sunburst radiating from the chest crest.
- Slug · argentina-2026-player-version-pre-match-shirt-blue-and-white-sunburst-2
- 采集正文块 · 14。与修复前正文一致，来源图片顺序一致。
- 提示词 · fxf-editorial-3.1。模型 · deepseek-flash。
- 任务历时 1498 秒，模型累计 49.3 秒，调用 21 次，生成 2 版。
- 输入 Token 17962，输出 Token 5305，缺用量字段 6 次。第二轮无用量记录。
- 请求上限 text 2300、text 4600、text 4400、vision 550。 thinking disabled，JSON 对象，温度使用服务默认，单次超时 22 秒。
- 评分 · 81 / 81。异常 · 响应结构：{title,description,titleIssues,descriptionIssues}；title=array(6)；description=array(7)。描述审核字段无效：accuracy（要求整数 0–20 和评分理由）。；Front views differ on whether black is part of the main color scheme (i4) or only light blue and white (i1, i3, i5)；Front views describe sleeve ends as cuffs (i1, i3) and as hems (i4, i5)

### 三方向标题候选

- design · Argentina 2026 Player Version Pre-Match Shirt – Blue and White Sunburst · title、i1、i3、i4、i5、i7 · 通过程序检查
- identity-seo · Argentina 2026 Pre-Match Player Version Football Shirt – Light Blue and White Sunburst · title、s1、s2、i1、i4 · 通过程序检查
- search · Argentina 2026 Player Version Pre-Match Short Sleeve Football Shirt – Blue and White Sunburst · title、s3、i1、i2 · 通过程序检查

### 审核版本

- 第 1 版 · 81 / 69 · Evidence i1 and i3 label them cuffs while i4 and i5 label them hems; the draft resolves a listed conflict without acknowledging it, and i2 refers to plain short sleeve hems.、Front views differ on whether black is part of the main color scheme (i4) or only light blue and white (i1, i3, i5)、Front views describe sleeve ends as cuffs (i1, i3) and as hems (i4, i5)
- 第 2 版 · 81 / 81 · Front views differ on whether black is part of the main color scheme (i4) or only light blue and white (i1, i3, i5)、Front views describe sleeve ends as cuffs (i1, i3) and as hems (i4, i5)

### 标题审核依据

- 16 分 · Identifies team, year, and Pre-Match Player Version via title/s2, but omits short-sleeve detail supported by s3 and does not resolve the noted front-color conflict (i4 black vs i1/i3/i5 blue-white).
- 22 分 · The 'Blue and White Sunburst' label is well supported by i1, i3, i4, i5, and i7 for the radiating motif; however 'Blue and White' ignores the conflicting black color description in i4, so visual accuracy is slightly reduced.
- 16 分 · Sunburst motif is a specific and differentiating feature versus neighbor swirl, chevron, stripes, and geometric designs, though the title still shares the generic 'Argentina 2026 Player Version' framing with many neighbors.
- 12 分 · Includes team, year, version, and design keyword useful for search, but does not incorporate short sleeve from s3 and relies on a design descriptor rather than confirmed type wording from the source title.
- 9 分 · Reads naturally and avoids promotional or commercial language; word order is clear though slightly long.
- 6 分 · Covers identity and design feature but misses confirmed short-sleeve spec (s3) and does not acknowledge the unresolved color conflict flagged in the facts.

### 描述审核依据

- 15 分 · Accurately states short-sleeve Argentina 2026 Player Version and the light blue/white sunburst from i1, i3, i4, i5, and crest details from i7; however the intro and design copy do not address the i4 conflict where black is listed as a front color, presenting only blue/white as settled.
- 23 分 · Strong visual detail drawn from evidence: radiating white sunburst (i1, i3, i4, i5), gold shield crest with AFA, striped band, laurels, three stars (i1, i5, i7), crew neckline and shoulder fade (i1, i3, i4, i5, i6), tonal back print (i2), and textured CLIMACOOL fabric (i9).
- 11 分 · Covers crest, front pattern, collar, shoulders, back, and fabric, but omits sleeve-end treatment despite conflict between cuffs (i1, i3) and hems (i4, i5, i2), and does not mention the small chest emblem in i5 or the angular mark in i6.
- 12 分 · Design sentences are product-specific rather than obviously copied from neighbors, though phrasing closely echoes the evidence image captions and the intro mirrors the meta description.
- 9 分 · Flows naturally without commercial tone; sentences are clear and non-promotional.
- 8 分 · Logical order from intro to crest, neckline, back, and fabric; could better group front color and sunburst before crest details.
- 3 分 · Includes natural descriptive terms like sunburst and pre-match, but the meta and intro repeat similar phrasing and the description misses a short-sleeve keyword emphasis.

### 商品事实档案

- source · This is a 2026 Player version Argentina football shirt in short sleeves. · title、s1、s2、s3
- image · The front is light blue and white with a large white sunburst pattern radiating from the chest crest. · i1、i3、i4、i5
- image · The back is light blue with a subtle tonal graphic print and a round neckline. · i2
- image · The collar is a light blue crew neck. · i1、i3、i4、i5、i6
- image · The shoulders transition from light blue at the top to white below. · i3、i4
- image · The sleeve ends are light blue. · i1、i3、i4、i5
- image · The chest crest is a gold shield with 'AFA' lettering, a light blue and white striped band at the top, laurel leaves on the sides, and three gold stars above. · i1、i5、i7
- image · A small dark printed 'CLIMACOOL' word mark appears near the hem. · i9
- image · The fabric has textured knit with dotted mesh zones and a chevron-patterned woven area near the top. · i9
- conflict · Front views differ on whether black is part of the main color scheme (i4) or only light blue and white (i1, i3, i5) ·
- conflict · Front views describe sleeve ends as cuffs (i1, i3) and as hems (i4, i5) ·
- unknown · Fabric composition ·
- unknown · Fit ·
- unknown · Official licensing or authenticity ·
- unknown · Stock, prices, discounts, customization and shipping ·
- unknown · Whether the small dark marking near the lower left side and the logo near the lower right hem are the same element ·
- unknown · What the back tonal graphic depicts ·

### 最终质量修复后完整英文描述

## Product Introduction

This short-sleeve Argentina 2026 Player version pre-match football shirt is light blue and white, with a white sunburst pattern radiating across the front from the chest crest.

## Design Details

- The crest is a gold shield with 'AFA' lettering, a light blue and white striped band at the top, laurel leaves at the sides and three gold stars above.
- The light blue crew neckline leads into shoulders that fade from light blue at the top to white below.
- The back is light blue with a subtle tonal graphic print beneath a round neckline.
- The fabric is a textured knit with dotted mesh zones and a chevron-patterned woven area near the top, with a small dark 'CLIMACOOL' word mark near the hem.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

### 修复前完整英文描述

## Product Introduction

Argentina 2026 Player Version Pre-Match Shirt – Blue and White Sunburst.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

### 逐图 ALT 与设计证据

- i1 · Front view of a light blue and white short-sleeve jersey on a mannequin, showing a centered crest above a large sunburst graphic · front · light blue and white · gradient with a sunburst graphic · Short-sleeve jersey displayed on a black mannequin, with a centered crest over a large radiating sun motif · HTTP 402
- i2 · Back view of a light blue and white short-sleeved shirt on a black mannequin, showing a faint tonal print. · back · light blue and white · subtle tonal graphic print · Short-sleeved shirt displayed on a black mannequin, shown from the rear with arms bent. · HTTP 402
- i3 · Upper-front view of a light blue and white jersey with a gold crest and sunburst graphic, displayed on a mannequin. · upper-front · light blue and white · gradient fade with a sunburst graphic · A blue and white jersey displayed on a black mannequin against a wire mesh backdrop; the front shows a crest with gold details and a radiating sun pattern. · HTTP 402
- i4 · Front view of a light blue and white jersey on a black mannequin, featuring a large sunburst graphic behind a centered crest · front · light blue, white and black · gradient light blue to white with sunburst graphic and textured dots · Short-sleeve jersey displayed on a black mannequin torso, showing a centered national team crest over a large radiating sun motif with three stars above · HTTP 402
- i5 · Front view of a short-sleeve jersey on a mannequin showing a light blue collar, light blue sleeves, and a crest-like badge above a large sunburst graphic · front · light blue and white · radiating sunburst graphic · light blue crew-neck collar and sleeve trims on a white torso with a large sun-like print · HTTP 402
- i6 · Close-up of a white textured jersey chest showing a light-blue ribbed crew collar and a gold and black emblem. · crest · white · textured knit with a repeating geometric weave · Ribbed light-blue crew collar above a gold and black emblem centered on the chest. · HTTP 402
- i7 · Close-up of a light blue woven fabric patch showing a gold AFA crest with three stars above it. · crest · light blue, white, gold, black · woven fabric with radiating lines · close-up of a woven crest showing a gold shield with AFA lettering, three stars above, and laurel leaves around it
- i8 · Close-up of a white and light blue textured garment hem with a small rectangular label. · hem · white with light blue · textured knit with a diagonal gradient · jacquard-style pattern on the fabric with a label near the hem
- i9 · Close-up of white textured knit fabric with a hem and a small dark printed word mark · fabric · white · textured knit with dotted mesh zones and a chevron-like woven area near the top · close-up of the lower side/hem area showing a stitched hem edge

## SEO 冲突与视觉复用定向复测

目标隔离 Worker 版本为 644ec214-1125-49b9-a420-d5e02ca486ea。两款均保持未上架，20 张参考图复用 13 张，仅 7 次视觉调用。

### Argentina 2026 Away Player Version Jersey – Black Swirl Print

[隔离草稿](https://fxf-ai-workflow-qa.fxf-isolated-edge-20261129.workers.dev/admin/imports?job=d608a5dc-1bf3-477d-a887-ee8d56ca4c94)

- SEO Title · 2026 Argentina Away Player Version Shirt – Black Swirl Graphic
- Meta Description · 2026 Argentina away jersey in player version with short sleeves. The black front and back carry a swirling flame-like line graphic, with a shield-shaped crest on one chest.
- Slug · argentina-2026-away-player-version-jersey-black-swirl-print
- 标题 / 描述评分 · 74 / 无有效评分
- ALT 候选 · 9/9
- 模型调用 · 10 次，输入 Token 19648，输出 Token 4693，缺用量 0 次。
- 核对事项 · Accent color is disputed (purple in i1/i2/i6 vs blue in i3/i4); 'lighter accents' is a safe hedge, but pairing back as 'same as front' ignores that only i1/i2 support purple while front upper views i3/i4 show blue.；Collar type disagrees across views: crew vs V-neck (i1, i3 vs i4)；Cuff treatment disagrees: white trim/band vs black ribbed cuff with white edge (i1, i3 vs i6)；Accent color reported as purple in some views and blue in others (i1, i6 vs i3, i4)；Chest logo placement differs: crest on right chest in one view, logo on right chest in another (i1 vs i3)；视觉冲突 collar（i1、i3、i4、i6）。；部分内容保存为安全草稿，原审核仅适用于修正前版本。

#### 保存的英文描述

## Product Introduction

This is the 2026 Argentina away jersey in player version, a short-sleeve shirt whose front and back are black with swirling flame-like line graphics in lighter accents. The signature detail is the shield-shaped crest on the wearer's right chest, with a star motif above and lettering inside; a small logo and lettering sit on the wearer's left chest.

## Design Details

- Light stripes run along the shoulder seams.
- A small rectangular tag is positioned near the lower side seam, and a small printed logo sits above the graphic on the fabric.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

#### 参考图 ALT

- i1 · Front view of a black short-sleeve jersey with purple and white swirling patterns, shown on a mannequin.
- i2 · Back view of a black short-sleeve top with purple and white swirling flame graphics and white-trimmed sleeves.
- i3 · Upper-front view of a black jersey with blue and white swirling patterns, white-trimmed collar, a crest on the left chest and a logo on the right chest.
- i4 · Close-up upper-front view of a black jersey with blue and white swirling patterns and a white Adidas trefoil on the chest.
- i5 · Close-up of a black shirt with a blue and white crest and swirling patterns
- i6 · Upper-front close-up of a black jersey with purple swirls showing a white trefoil logo and striped shoulder
- i7 · Sleeve view of a black jersey with blue and white wavy patterns, white shoulder stripes, and a white-tipped cuff.
- i8 · Close-up of a black jersey showing a rectangular Adidas trefoil and AFA crest patch beside blue and white wavy graphics
- i9 · Close-up of black textured fabric with purple and white swirling graphic and small printed logo

### Argentina 2026 Player Version Goalkeeper Jersey in Black with Geometric Print

[隔离草稿](https://fxf-ai-workflow-qa.fxf-isolated-edge-20261129.workers.dev/admin/imports?job=992b336e-ab4d-4fbf-8d43-08491f1b0c18)

- SEO Title · Argentina 2026 Goalkeeper Player Version Jersey – Black Geometric Print and 1893 Back Detail
- Meta Description · Argentina 2026 player version goalkeeper jersey in black, with light blue shoulder stripes, a tonal upper front, a multicolored geometric print on the lower front, and 1893 below the back collar.
- Slug · argentina-2026-player-version-goalkeeper-jersey-in-black-with-geometric-print
- 标题 / 描述评分 · 84 / 无有效评分
- ALT 候选 · 10/11
- 模型调用 · 11 次，输入 Token 23485，输出 Token 4990，缺用量 0 次。
- 核对事项 · Evidence i5 describes the side as dark gray, which conflicts with the black main body asserted in the intro; the draft omits this unresolved color discrepancy, risking an inaccurate visual claim.；Crest badges differ across front views: i1 shows two white chest emblems, i3 shows a single shield-shaped FIFA 2022 badge at center chest, and i10 shows only a partial white crest at the left chest edge；Shoulder stripe count varies: i1/i3 describe light blue stripes without a count, while i10 states three light blue stripes；Sleeve cuff finish differs: i3 mentions a light blue edge on dark sleeve ends, while i10 shows a black sleeve hem；Base color described as mainly black (i1), black (i3), and black with light blue (i10); side view i5 reports dark gray；Crest close-ups show a FIFA World Champions 2022 badge (i6) and a three-star AFA crest (i8), which do not clearly match the front-view crest descriptions；来源图片识别不完整。；部分内容保存为安全草稿，原审核仅适用于修正前版本。

#### 保存的英文描述

## Product Introduction

The Argentina 2026 player version goalkeeper football shirt is a short-sleeve jersey with a black main body, light blue stripes along the shoulders and an abstract multicolored geometric print across the lower front and hem.

## Design Details

- The crew neck collar is black, and the upper front carries a subtle tonal textured pattern above the geometric lower section.
- The back panel shows a tone-on-tone wavy texture with '1893' printed in light blue below the collar, and raglan-style seam lines on the upper back.
- A white three-stripe logo sits on the right chest, and a woven jock tag reads 'LICENSED PRODUCT'.

## Wholesale Pricing

Our tiered wholesale pricing offers better value for larger orders:

- 1–9 pieces: US$14 per piece
- 10–49 pieces: US$12 per piece (Save US$2 per piece)
- 50–199 pieces: US$10 per piece (Save US$4 per piece)
- 200+ pieces: US$9 per piece (Save US$5 per piece)

## Customization

- **Name and number printing:** +$1 per piece.
- **Sponsor logo printing:** +$1–$2 per piece.

## Shipping & Delivery

Worldwide DHL or FedEx shipping with tracking, with an estimated transit time of 5–12 days door to door. Most US and EU orders ship DDP, with duties prepaid.

## Contact Us

Contact us via WhatsApp with your order quantity and customization requirements for a precise wholesale quotation.

#### 参考图 ALT

- i1 · Front view of a black short-sleeved jersey on a mannequin with light blue shoulder stripes and a white chest badge
- i2 · Back view of a black short-sleeved top displayed on a mannequin, showing '1893' below the collar and patterned sleeves.
- i3 · Upper-front view of a black jersey on a mannequin with light blue shoulder stripes and a white FIFA 2022 badge
- i4 · Back view of a black shirt showing light blue 1893 below the collar
- i5 · Side view of a dark gray top showing an abstract patterned side panel, sleeve and partial white crest.
- i6 · Close-up crest view of a dark garment showing a gold FIFA World Champions 2022 badge and part of a crest at right
- i7 · Close-up of a black textured fabric with a white three-bar diagonal logo
- i8 · Close-up back view of a black jersey showing a shield crest with three stars and light blue stripes
- i9 · 视觉模型返回的拍摄角度字段缺失或无效。
- i10 · Upper-front view of a black short-sleeved shirt with light blue shoulder stripes and a partial white crest on the chest
- i11 · Close-up of an Adidas jock tag on black fabric with pink and blue geometric patterns
