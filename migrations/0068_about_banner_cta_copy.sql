-- Update the reviewed copy only. Keep custom values and other About fields.
WITH copy(key, field, previous, replacement) AS (
  VALUES
    ('site_content:about:en', 'title', 'About Us', 'About FXFSource'),
    ('site_content:about:en', 'bannerIntro', 'Your direct sportswear manufacturing and wholesale supply partner.', 'Professional Sportswear Manufacturer & Global Wholesale Supplier'),
    ('site_content:about:en', 'closingTitle', 'Let''s Work Together', 'Let''s Build Your Next Order'),
    ('site_content:about:en', 'closingIntro', 'Contact us to discuss your wholesale sportswear requirements and customization options.', 'Contact us for wholesale sportswear pricing and customized teamwear solutions.'),
    ('site_content:about:en', 'cta', 'Talk to us on WhatsApp', 'Contact Us on WhatsApp'),
    ('site_content:about:en', 'productsCta', NULL, 'View Products'),
    ('site_content:about:zh-CN', 'title', 'About FXFSource', '关于 FXFSource'),
    ('site_content:about:zh-CN', 'bannerIntro', '专注运动服饰生产、团队定制及国际批发供应，为全球客户提供专业采购支持。', '专业运动服饰生产工厂与全球批发供应商'),
    ('site_content:about:zh-CN', 'closingTitle', NULL, '开启您的采购合作'),
    ('site_content:about:zh-CN', 'closingIntro', '欢迎联系我们，了解运动服饰批发报价、产品供应及定制服务。', '联系我们，获取运动服饰批发报价及个性化定制方案。'),
    ('site_content:about:zh-CN', 'cta', 'Talk to us on WhatsApp', 'WhatsApp 联系我们'),
    ('site_content:about:zh-CN', 'productsCta', NULL, '查看产品')
)
UPDATE settings
SET value = json_patch(value, (
  SELECT json_group_object(field, replacement)
  FROM copy
  WHERE copy.key = settings.key
    AND (json_extract(settings.value, '$.' || field) IS NULL
      OR json_extract(settings.value, '$.' || field) IS previous)
)), updated_at = datetime('now')
WHERE key IN (SELECT key FROM copy)
  AND CASE WHEN json_valid(value) THEN json_type(value) = 'object' ELSE 0 END;
