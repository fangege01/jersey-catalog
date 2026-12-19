-- Run once per installation if the standard root is missing. No change to historical slugs.
INSERT INTO categories (public_id,name,slug,standard_key,enabled,robots_index,robots_follow,sort_order)
SELECT 'cat_b7kx92tvq8','Football Leagues','football-leagues','football leagues',1,0,1,10
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE slug='football-leagues'
 OR lower(name) IN ('football leagues','足球联赛') OR standard_key='football leagues')
AND NOT EXISTS (SELECT 1 FROM storefront_translations WHERE entity='category' AND title='足球联赛')
AND NOT EXISTS (SELECT 1 FROM category_slug_redirects WHERE slug='football-leagues');
INSERT INTO storefront_translations(locale,entity,public_id,title,revision,updated_at)
SELECT 'zh-CN','category',public_id,'足球联赛',1,CURRENT_TIMESTAMP FROM categories
WHERE public_id='cat_b7kx92tvq8' AND slug='football-leagues'
AND NOT EXISTS (SELECT 1 FROM storefront_translations WHERE entity='category' AND locale='zh-CN' AND public_id='cat_b7kx92tvq8');
