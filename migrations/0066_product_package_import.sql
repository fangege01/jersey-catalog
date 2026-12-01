CREATE UNIQUE INDEX idx_ai_product_package_id ON ai_product_jobs(json_extract(source_json,'$.package.id'))
WHERE json_valid(source_json) AND json_extract(source_json,'$.package.id') IS NOT NULL;
CREATE UNIQUE INDEX idx_ai_product_package_checksum ON ai_product_jobs(json_extract(source_json,'$.package.checksum'))
WHERE json_valid(source_json) AND json_extract(source_json,'$.package.checksum') IS NOT NULL;
CREATE UNIQUE INDEX idx_ai_product_package_name ON ai_product_jobs(json_extract(source_json,'$.package.nameKey'))
WHERE json_valid(source_json) AND json_extract(source_json,'$.package.nameKey') IS NOT NULL;
