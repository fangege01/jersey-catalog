-- No changes to storefront data or existing execution flags.
CREATE TABLE locale_memory (
 digest TEXT PRIMARY KEY, translation TEXT NOT NULL,
 reviewed INTEGER NOT NULL DEFAULT 0 CHECK(reviewed IN (0,1))
) WITHOUT ROWID;
ALTER TABLE locale_policy ADD COLUMN burst INTEGER NOT NULL DEFAULT 0 CHECK(burst IN (0,1));
ALTER TABLE locale_policy ADD COLUMN cooldown INTEGER NOT NULL DEFAULT 0;
ALTER TABLE locale_policy ADD COLUMN failures INTEGER NOT NULL DEFAULT 0;
ALTER TABLE locale_usage ADD COLUMN reused INTEGER NOT NULL DEFAULT 0;
CREATE INDEX locale_inflight ON locale_queue(locale,available) WHERE lease IS NOT NULL;
