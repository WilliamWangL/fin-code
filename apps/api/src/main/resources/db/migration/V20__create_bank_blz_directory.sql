-- German bank code (Bankleitzahl, BLZ) directory backing GET /v1/blz/{code}.
-- Rows are loaded from the Deutsche Bundesbank Bankleitzahlendatei (official
-- BLZ file, quarterly updates); each primary BLZ maps to its institution and
-- the accompanying BIC where the source publishes one.

CREATE TABLE IF NOT EXISTS `bank_blz_directory` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT COMMENT '主键',
  `blz` char(8) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '德国银行代码 Bankleitzahl（8 位数字）',
  `bank_name` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT '' COMMENT '银行名称',
  `city` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT '' COMMENT '银行所在地城市',
  `postal_code` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT '' COMMENT '邮编',
  `bic` varchar(11) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '该 BLZ 对应的 BIC（源文件未公布时为空）',
  `country_code` char(2) COLLATE utf8mb4_unicode_ci DEFAULT 'DE' COMMENT '国家代码 ISO 3166-1 alpha-2',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE KEY `uk_blz` (`blz`) USING BTREE,
  KEY `idx_blz_bic` (`bic`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC COMMENT='德国银行代码（BLZ）目录，来源：德意志联邦银行';