-- Keep all source-copy invalidations and the existing queue policy. No rows are republished.
DROP TRIGGER intl_products_UPDATE;
CREATE TRIGGER intl_products_UPDATE AFTER UPDATE OF name,description,slug,active,seo_title,meta_description,detail_sections,import_seo_json,team,image_key,release_year,catalog_category_id,product_type,sleeve_type,product_tags ON products
WHEN (OLD.name IS NOT NEW.name OR
 OLD.description IS NOT NEW.description OR
 OLD.slug IS NOT NEW.slug OR
 OLD.active IS NOT NEW.active OR
 OLD.seo_title IS NOT NEW.seo_title OR
 OLD.meta_description IS NOT NEW.meta_description OR
 OLD.detail_sections IS NOT NEW.detail_sections OR
 OLD.import_seo_json IS NOT NEW.import_seo_json OR
 OLD.team IS NOT NEW.team OR
 OLD.image_key IS NOT NEW.image_key OR
 -- Only backfill an unambiguous year already rendered from the English title.
 (OLD.release_year IS NOT NEW.release_year AND NOT (
    OLD.release_year IS NULL AND NEW.release_year IS NOT NULL
    AND NEW.release_year BETWEEN 1900 AND 2099
    AND (' ' || NEW.name || ' ') GLOB ('* ' || NEW.release_year || '[ /-]*')
    AND NEW.name NOT GLOB '*[12][90][0-9][0-9]*[12][90][0-9][0-9]*'
 )) OR
 OLD.catalog_category_id IS NOT NEW.catalog_category_id OR
 OLD.sleeve_type IS NOT NEW.sleeve_type OR
 -- ProductDetail renders type and tags as one deduplicated badge set.
 -- Reordering, deduplicating or moving an existing label needs no translation.
 ((OLD.product_type IS NOT NEW.product_type OR
 OLD.product_tags IS NOT NEW.product_tags)
 AND CASE
   WHEN NOT json_valid(coalesce(OLD.product_tags,'[]')) OR NOT json_valid(coalesce(NEW.product_tags,'[]')) THEN 1
   WHEN json_type(coalesce(OLD.product_tags,'[]')) <> 'array' OR json_type(coalesce(NEW.product_tags,'[]')) <> 'array' THEN 1
   ELSE EXISTS (
     SELECT value FROM (
       SELECT OLD.product_type AS value, 0 AS side
       UNION ALL SELECT value, 0 FROM json_each(OLD.product_tags) WHERE type='text'
       UNION ALL SELECT NEW.product_type, 1
       UNION ALL SELECT value, 1 FROM json_each(NEW.product_tags) WHERE type='text'
     ) WHERE value IS NOT NULL AND value <> ''
     GROUP BY value HAVING min(side)=max(side)
   )
 END)) AND NEW.public_id IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='product' AND public_id=NEW.public_id;
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'product',NEW.public_id,hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
