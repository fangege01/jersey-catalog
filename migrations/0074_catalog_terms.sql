-- Derived search data only. One document per live product, independent of UI language.
-- Keep both legacy indexes intact for existing readers / rollback.
CREATE VIRTUAL TABLE catalog_terms USING fts5(
  team, name, attributes, description, translations,
  tokenize='unicode61 remove_diacritics 2'
);

-- Spelling suggestions on a miss can read terms without fetching every product body.
CREATE VIRTUAL TABLE catalog_words USING fts5vocab(catalog_terms, 'row');

-- The publication body is a page snapshot, including navigation. Admit translations
-- only for source segments belonging to this product, never the whole page.
CREATE VIEW catalog_documents AS
SELECT p.id, p.team, p.name || ' ' || coalesce((
    SELECT group_concat(t.title,' ') FROM locale_publications l
    JOIN languages g ON g.locale=l.locale AND g.is_enabled=1
    JOIN storefront_translations t USING(locale,entity,public_id)
    WHERE l.entity='product' AND l.public_id=p.public_id AND l.status='published'
  ),'') AS names,
  trim(coalesce(p.product_type,'') || ' ' || coalesce(p.product_tags,'') || ' ' ||
       coalesce(p.sleeve_type,'') || ' ' || coalesce(p.release_year,'')) AS attributes,
  p.description,
  (SELECT group_concat(coalesce((
    SELECT group_concat(j.value,' ')
    FROM json_each(CASE WHEN json_valid(t.publication_json) THEN t.publication_json ELSE '{}' END,'$.labels') j
    WHERE j.type='text' AND length(trim(j.key))>0 AND instr(p.description,j.key)>0
  ),''),' ')
   FROM locale_publications l JOIN languages g ON g.locale=l.locale AND g.is_enabled=1
   JOIN storefront_translations t USING(locale,entity,public_id)
   WHERE l.entity='product' AND l.public_id=p.public_id AND l.status='published'
  ) AS translations
FROM products p WHERE p.active=1;

INSERT INTO catalog_terms(rowid,team,name,attributes,description,translations)
SELECT * FROM catalog_documents;

CREATE TRIGGER catalog_terms_add AFTER INSERT ON products
WHEN NEW.active=1
BEGIN
  INSERT INTO catalog_terms(rowid,team,name,attributes,description,translations)
  SELECT * FROM catalog_documents WHERE id=NEW.id;
END;

CREATE TRIGGER catalog_terms_edit AFTER UPDATE OF active,name,team,description,product_type,product_tags,sleeve_type,release_year,public_id ON products
WHEN OLD.active IS NOT NEW.active OR OLD.name IS NOT NEW.name OR OLD.team IS NOT NEW.team
 OR OLD.description IS NOT NEW.description OR OLD.product_type IS NOT NEW.product_type
 OR OLD.product_tags IS NOT NEW.product_tags OR OLD.sleeve_type IS NOT NEW.sleeve_type
 OR OLD.release_year IS NOT NEW.release_year OR OLD.public_id IS NOT NEW.public_id
BEGIN
  DELETE FROM catalog_terms WHERE rowid=NEW.id;
  INSERT INTO catalog_terms(rowid,team,name,attributes,description,translations)
  SELECT * FROM catalog_documents WHERE id=NEW.id;
END;

CREATE TRIGGER catalog_terms_remove AFTER DELETE ON products
WHEN OLD.active=1
BEGIN
  DELETE FROM catalog_terms WHERE rowid=OLD.id;
END;

CREATE TRIGGER catalog_terms_publish AFTER INSERT ON locale_publications
WHEN NEW.entity='product' AND NEW.status='published'
BEGIN
  DELETE FROM catalog_terms WHERE rowid=(SELECT id FROM products WHERE public_id=NEW.public_id);
  INSERT INTO catalog_terms(rowid,team,name,attributes,description,translations)
  SELECT * FROM catalog_documents WHERE id=(SELECT id FROM products WHERE public_id=NEW.public_id);
END;

CREATE TRIGGER catalog_terms_status AFTER UPDATE OF status ON locale_publications
WHEN NEW.entity='product' AND OLD.status<>NEW.status AND (NEW.status='published' OR OLD.status='published')
BEGIN
  DELETE FROM catalog_terms WHERE rowid=(SELECT id FROM products WHERE public_id=NEW.public_id);
  INSERT INTO catalog_terms(rowid,team,name,attributes,description,translations)
  SELECT * FROM catalog_documents WHERE id=(SELECT id FROM products WHERE public_id=NEW.public_id);
END;

CREATE TRIGGER catalog_terms_unpublish AFTER DELETE ON locale_publications
WHEN OLD.entity='product' AND OLD.status='published'
BEGIN
  DELETE FROM catalog_terms WHERE rowid=(SELECT id FROM products WHERE public_id=OLD.public_id);
  INSERT INTO catalog_terms(rowid,team,name,attributes,description,translations)
  SELECT * FROM catalog_documents WHERE id=(SELECT id FROM products WHERE public_id=OLD.public_id);
END;

CREATE TRIGGER catalog_terms_copy AFTER UPDATE OF title,publication_json ON storefront_translations
WHEN NEW.entity='product' AND EXISTS (SELECT 1 FROM locale_publications
  WHERE locale=NEW.locale AND entity='product' AND public_id=NEW.public_id AND status='published')
BEGIN
  DELETE FROM catalog_terms WHERE rowid=(SELECT id FROM products WHERE public_id=NEW.public_id);
  INSERT INTO catalog_terms(rowid,team,name,attributes,description,translations)
  SELECT * FROM catalog_documents WHERE id=(SELECT id FROM products WHERE public_id=NEW.public_id);
END;

CREATE TRIGGER catalog_terms_language AFTER UPDATE OF is_enabled ON languages
WHEN OLD.is_enabled<>NEW.is_enabled
BEGIN
  DELETE FROM catalog_terms WHERE rowid IN (SELECT p.id FROM locale_publications l JOIN products p ON p.public_id=l.public_id
    WHERE l.locale=NEW.locale AND l.entity='product' AND l.status='published');
  INSERT INTO catalog_terms(rowid,team,name,attributes,description,translations)
  SELECT * FROM catalog_documents WHERE id IN (SELECT p.id FROM locale_publications l JOIN products p ON p.public_id=l.public_id
    WHERE l.locale=NEW.locale AND l.entity='product' AND l.status='published');
END;
