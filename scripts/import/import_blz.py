#!/usr/bin/env python3
"""Generate the German bank code (BLZ) import SQL from the official Bundesbank file.

Reads the Deutsche Bundesbank Bankleitzahlendatei (bank sort code file,
data/blz/BLZ_TXT.TXT extracted from blz-aktuell-txt-zip-data.zip) and emits:

  data/blz/import_blz.sql                          import for the fincode DB
  apps/web/src/lib/data/generated/blz-de.json      static search index for /blz

Why this source
---------------
The Bundesbank is the registrar of German bank sort codes (Bankleitzahlen,
BLZ) and publishes the BLZ-to-BIC mapping used for the SEPA "IBAN only" rule.
The public TXT version is a free download, updated quarterly (Monday after
the first Saturday of March / June / September / December):
https://www.bundesbank.de/de/aufgaben/unbarer-zahlungsverkehr/serviceangebot/bankleitzahlen/bankleitzahlen-602638

Record layout (fixed width, 168 chars, ISO-8859-1 encoded)
----------------------------------------------------------
  pos   1-8    BLZ (8 digits)
  pos   9      Merkmal: 1 = BLZ-carrying payment service provider, 2 = subordinate
  pos  10-67   Bezeichnung (institution name, 58)
  pos  68-72   PLZ (postal code, 5)
  pos  73-107  Ort (city, 35)
  pos 108-134  Kurzbezeichnung (short name, 27)
  pos 135-139  PAN (5)
  pos 140-150  BIC (11, blank when the institution has no SEPA BIC)
  pos 151-152  check-digit method (2)
  pos 153-158  record number (6)
  pos 159    Änderungskennzeichen: A added / M modified / U unchanged / D deleted
  pos 160    Löschkennzeichen: 0 active / 1 deleted
  pos 161-168  successor BLZ (8, zeros when none)

Selection rules (per the Bundesbank record description): only Merkmal=1
records carry their own bank identity; records flagged D (deleted) or
Löschkennzeichen=1 must not be used.

Outputs
-------
bank_blz_directory         PRIMARY dataset: one row per primary BLZ (~3.4k),
                           with institution name, city, postal code and the
                           accompanying BIC (NULL when the file omits it).
                           Backs GET /v1/blz/{code} and the /blz pages.
bank_swift_code_directory  auxiliary: one row per unique BIC (~3.0k) so the
                           IBAN -> BLZ -> BIC -> bank chain resolves. The
                           display name is the most frequent institution name;
                           the city is the most frequent city across ALL of the
                           BIC's primary records (head-office records carry
                           decorated names like "Commerzbank Gf ZRK", so
                           restricting the city vote to the bare-name subset
                           would pick a retail branch town).
iban_bank_code_map         auxiliary: one row per (DE, BLZ) with a BIC (~3.4k),
                           the lookup table behind GET /v1/iban/{iban}.
financial_institution      one row per unique bank name (~2.1k) so the /banks
                           directory lists German banks (export_snapshot.py).
bank_branch                one row per (institution, city); the BLZ file has
                           no branch captions, the city is the branch point.
bank_identifier            BANK_CODE per BLZ on its branch; SWIFT per unique
                           BIC on the head branch (uk type+value is unique).
data_source                provenance row (guarded, re-runnable).

The generated JSON carries one row per BLZ plus the validity window of the
source file; the /blz page renders the top rows at build time and lazy-loads
the full index from /api/directory/blz-index.

Re-runnable: a defensive pre-clean removes the DE rows of a previous run
(directory tables and institution layer) before insert. Slugs follow the V17
backfill rule scoped to DE, with the website static-slug contract: published
static slugs are never shadowed, and deutsche-bank / commerzbank are restored
onto their directory rows so the static pages fold by name and re-query live.

Usage:
  python3 scripts/import/import_blz.py [--data DIR] [--out FILE]
      [--valid-from YYYY-MM-DD] [--valid-to YYYY-MM-DD]
Then import with (dev stack):
  docker exec -i fincode-mysql mysql -ufincode -pfincode_dev fincode < data/blz/import_blz.sql
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import Counter
from datetime import date
from pathlib import Path

from static_contract import website_static_slugs

SOURCE_NAME = "German Bankleitzahlen (Deutsche Bundesbank BLZ file)"
SOURCE_PROVIDER = "Deutsche Bundesbank"
SOURCE_URL = ("https://www.bundesbank.de/de/aufgaben/unbarer-zahlungsverkehr/"
              "serviceangebot/bankleitzahlen/bankleitzahlen-602638")
SOURCE_LICENSE = "Bundesbank bank sort code file terms (public version, non-binding)"

BIC_RE = re.compile(r"[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?")
RECORD_LEN = 168
BATCH = 500

here = Path(__file__).resolve().parent


def sql_str(value: str) -> str:
    """Quote a string literal for MySQL (backslash is an escape character)."""
    return "'" + value.replace("\\", "\\\\").replace("'", "''") + "'"


def nfc(value: str) -> str:
    return unicodedata.normalize("NFC", value)


def parse_records(path: Path) -> list[dict[str, str]]:
    text = path.read_bytes().decode("latin-1")
    records = []
    for line in text.splitlines():
        if len(line) != RECORD_LEN:
            raise ValueError(f"unexpected record length {len(line)}: {line[:20]!r}")
        records.append({
            "blz": line[0:8],
            "merkmal": line[8],
            "name": nfc(line[9:67].strip()),
            "plz": line[67:72].strip(),
            "city": nfc(line[72:107].strip()),
            "bic": line[139:150].strip(),
            "change": line[158],
            "deleted": line[159],
        })
    return records


def select_primary(records: list[dict[str, str]]) -> list[dict[str, str]]:
    """Merkmal=1, not deleted: every BLZ that carries its own bank identity."""
    return [
        r for r in records
        if r["merkmal"] == "1" and r["deleted"] == "0" and r["change"] != "D"
    ]


def with_bic(primary: list[dict[str, str]]) -> list[dict[str, str]]:
    """Subset usable for the IBAN -> SWIFT enrichment chain (well-formed BIC)."""
    return [r for r in primary if r["bic"] and BIC_RE.fullmatch(r["bic"])]


def build_directory(bic_rows: list[dict[str, str]]) -> list[dict]:
    """One row per unique BIC; name/city/postal from the most frequent values."""
    by_bic: dict[str, list[dict[str, str]]] = {}
    for r in bic_rows:
        by_bic.setdefault(r["bic"], []).append(r)
    rows = []
    for bic, group in by_bic.items():
        group.sort(key=lambda r: r["blz"])
        name = Counter(r["name"] for r in group).most_common(1)[0][0]
        city = Counter(r["city"] for r in group).most_common(1)[0][0]
        located = [r for r in group if r["city"] == city]
        plz = Counter(r["plz"] for r in located).most_common(1)[0][0]
        rows.append({"bic": bic, "name": name, "city": city, "plz": plz,
                     "blzCount": len(group)})
    # Major banks first (most BLZs), then alphabetical for a stable export.
    rows.sort(key=lambda r: (-r["blzCount"], r["bic"]))
    return rows


def build_sql(primary: list[dict[str, str]], bic_rows: list[dict[str, str]],
              directory: list[dict], valid_from: str, valid_to: str) -> str:
    parts: list[str] = []
    parts.append(
        "SET NAMES utf8mb4;\n"
        "\n"
        "-- -----------------------------------------------------------------\n"
        f"-- German bank code (BLZ) import - Deutsche Bundesbank Bankleitzahlendatei\n"
        f"-- Valid {valid_from} .. {valid_to} (quarterly file).\n"
        "-- -----------------------------------------------------------------\n"
        "INSERT INTO data_source (name, source_type, provider, source_url, license,\n"
        "                         commercial_use, redistribution_allowed, storage_allowed,\n"
        "                         retrieved_at, status)\n"
        f"SELECT {sql_str(SOURCE_NAME)}, 'OFFICIAL', {sql_str(SOURCE_PROVIDER)},\n"
        f"       {sql_str(SOURCE_URL)}, {sql_str(SOURCE_LICENSE)},\n"
        "       TRUE, FALSE, TRUE, UTC_TIMESTAMP(6), 'ACTIVE'\n"
        f"WHERE NOT EXISTS (SELECT 1 FROM data_source WHERE name = {sql_str(SOURCE_NAME)});\n"
        "\n"
        "-- Defensive pre-clean: drop the DE rows of a previous run.\n"
        "START TRANSACTION;\n"
        "DELETE FROM bank_blz_directory WHERE country_code = 'DE';\n"
        "DELETE FROM iban_bank_code_map WHERE country_code = 'DE';\n"
        "DELETE FROM bank_swift_code_directory WHERE country_code = 'DE';\n"
    )

    # Primary dataset: one row per BLZ, BIC as companion column (may be NULL).
    values = [
        f"({sql_str(r['blz'])}, {sql_str(r['name'])}, {sql_str(r['city'])}, "
        f"{sql_str(r['plz'])}, {sql_str(r['bic']) if r['bic'] else 'NULL'}, 'DE')"
        for r in sorted(primary, key=lambda r: r["blz"])
    ]
    for i in range(0, len(values), BATCH):
        parts.append(
            "INSERT INTO bank_blz_directory\n"
            "  (blz, bank_name, city, postal_code, bic, country_code)\nVALUES\n  "
            + ",\n  ".join(values[i:i + BATCH]) + ";\n"
        )

    values = [
        f"({sql_str(r['bic'])}, NULL, {sql_str(r['name'])}, NULL, "
        f"{sql_str(r['city'])}, NULL, {sql_str(r['plz'])}, 'Germany', 'DE', 'ACTIVE')"
        for r in directory
    ]
    for i in range(0, len(values), BATCH):
        parts.append(
            "INSERT INTO bank_swift_code_directory\n"
            "  (swift_code, institution_id, bank_name, address, city, region,\n"
            "   postal_code, country, country_code, record_status)\nVALUES\n  "
            + ",\n  ".join(values[i:i + BATCH]) + ";\n"
        )

    values = [
        f"('DE', {sql_str(r['blz'])}, {sql_str(r['bic'])})"
        for r in sorted(bic_rows, key=lambda r: r["blz"])
    ]
    for i in range(0, len(values), BATCH):
        parts.append(
            "INSERT INTO iban_bank_code_map (country_code, bank_code, swift_code)\nVALUES\n  "
            + ",\n  ".join(values[i:i + BATCH]) + ";\n"
        )

    parts.append("COMMIT;\n")
    parts.append(build_institution_sql(primary))
    return "\n".join(parts)


def build_institution_sql(primary: list[dict[str, str]]) -> str:
    """Institution layer for the /banks directory (mirrors import_sortcodes).

    Name joins use utf8mb4_bin: the schema collation is accent/case
    insensitive, so case-variant captions ("DZ BANK" / "DZ Bank") would
    fan out one staged code onto two institutions and trip the identifier
    unique key. The export merge layer folds such variants for display.
    """
    parts: list[str] = []
    institutions: dict[str, str] = {}
    for r in primary:
        institutions.setdefault(
            r["name"], "CENTRAL_BANK" if r["name"] == "Bundesbank" else "BANK")

    parts.append(
        "\n"
        "-- -----------------------------------------------------------------\n"
        "-- Institution layer: one financial_institution per unique bank name,\n"
        "-- one bank_branch per (name, city), BANK_CODE identifier per BLZ and\n"
        "-- one SWIFT identifier per unique BIC (head branch). Feeds the /banks\n"
        "-- directory via export_snapshot.py --countries DE.\n"
        "-- -----------------------------------------------------------------\n"
        "UPDATE country SET local_identifier_type = 'BANK_CODE' WHERE iso2 = 'DE';\n"
        "SET @de_id := (SELECT id FROM country WHERE iso2 = 'DE' LIMIT 1);\n"
        "SET @src_id := (SELECT id FROM data_source WHERE name = "
        f"{sql_str(SOURCE_NAME)} ORDER BY id LIMIT 1);\n"
        "\n"
        "-- Defensive pre-clean of the institution layer (identifiers ->\n"
        "-- branches -> institutions), scoped to this import's source.\n"
        "START TRANSACTION;\n"
        "DELETE bi FROM bank_identifier bi\n"
        "JOIN financial_institution fi ON fi.id = bi.institution_id\n"
        "WHERE fi.country_id = @de_id\n"
        "  AND bi.identifier_type IN ('BANK_CODE', 'SWIFT')\n"
        "  AND bi.source_id = @src_id;\n"
        "DELETE bb FROM bank_branch bb\n"
        "JOIN financial_institution fi ON fi.id = bb.institution_id\n"
        "WHERE fi.country_id = @de_id\n"
        "  AND NOT EXISTS (SELECT 1 FROM bank_identifier bi WHERE bi.branch_id = bb.id);\n"
        "DELETE fi FROM financial_institution fi\n"
        "WHERE fi.country_id = @de_id\n"
        "  AND NOT EXISTS (SELECT 1 FROM bank_identifier bi WHERE bi.institution_id = fi.id);\n"
        "COMMIT;\n"
    )

    # A previously failed run can leave the throwaway join index behind.
    parts.append(
        "-- Drop a leftover throwaway join index from an aborted run.\n"
        "SET @drop_idx := IF(EXISTS(SELECT 1 FROM information_schema.statistics\n"
        "         WHERE table_schema = DATABASE() AND table_name = 'bank_branch'\n"
        "           AND index_name = 'idx_blz_import_join'),\n"
        "  'ALTER TABLE bank_branch DROP INDEX idx_blz_import_join', 'SELECT 1');\n"
        "PREPARE stmt FROM @drop_idx; EXECUTE stmt; DEALLOCATE PREPARE stmt;\n"
    )

    parts.append(
        "-- Staging table: one row per primary BLZ.\n"
        "CREATE TEMPORARY TABLE tmp_blz_code (\n"
        "    blz         CHAR(8)      NOT NULL PRIMARY KEY,\n"
        "    inst_name   VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,\n"
        "    branch_name VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,\n"
        "    city        VARCHAR(100) NOT NULL,\n"
        "    plz         VARCHAR(20)  NOT NULL,\n"
        "    bic         VARCHAR(11)  NULL,\n"
        "    KEY idx_tmp_blz_inst (inst_name)\n"
        ") ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;\n"
    )
    batch: list[str] = []
    for r in sorted(primary, key=lambda r: r["blz"]):
        branch = r["city"] or r["name"]
        batch.append(
            f"({sql_str(r['blz'])},{sql_str(r['name'])},{sql_str(branch)},"
            f"{sql_str(r['city'])},{sql_str(r['plz'])},"
            f"{sql_str(r['bic']) if r['bic'] else 'NULL'})"
        )
        if len(batch) >= BATCH:
            parts.append("INSERT INTO tmp_blz_code VALUES\n  " + ",\n  ".join(batch) + ";\n")
            batch = []
    if batch:
        parts.append("INSERT INTO tmp_blz_code VALUES\n  " + ",\n  ".join(batch) + ";\n")

    inst_batch = [
        f"({sql_str(name)},{sql_str(name)},{sql_str(name)},{sql_str(name)},"
        f"{sql_str(name[:64])},@de_id,{sql_str(inst_type)},'ACTIVE')"
        for name, inst_type in institutions.items()
    ]
    parts.append("START TRANSACTION;\n")
    for i in range(0, len(inst_batch), BATCH):
        parts.append(
            "INSERT INTO financial_institution (legal_name, name_en, name_local, name_norm,\n"
            "                                   short_name, country_id, institution_type, status) VALUES\n  "
            + ",\n  ".join(inst_batch[i:i + BATCH]) + ";\n"
        )

    parts.append(
        "\n"
        "-- Branch points: one per (institution, city); several BLZs of the\n"
        "-- same town collapse onto one branch and carry several codes.\n"
        "INSERT INTO bank_branch (institution_id, branch_name, city, postal_code, status)\n"
        "SELECT fi.id, t.branch_name, MIN(t.city), MIN(t.plz), 'ACTIVE'\n"
        "FROM tmp_blz_code t\n"
        "JOIN financial_institution fi\n"
        "  ON fi.name_en = t.inst_name COLLATE utf8mb4_bin AND fi.country_id = @de_id\n"
        "GROUP BY fi.id, t.branch_name;\n"
        "COMMIT;\n"
        "\n"
        "-- Throwaway join index for the identifier back-fill.\n"
        "ALTER TABLE bank_branch ADD INDEX idx_blz_import_join\n"
        "    (institution_id, branch_name);\n"
        "\n"
        "START TRANSACTION;\n"
        "-- BLZ identifiers, one per staged code, linked back to the branch.\n"
        "INSERT INTO bank_identifier (institution_id, branch_id, identifier_type, identifier_value,\n"
        "                             country_code, status, source_id)\n"
        "SELECT fi.id, bb.id, 'BANK_CODE', t.blz, 'DE', 'ACTIVE', @src_id\n"
        "FROM tmp_blz_code t\n"
        "JOIN financial_institution fi\n"
        "  ON fi.name_en = t.inst_name COLLATE utf8mb4_bin AND fi.country_id = @de_id\n"
        "JOIN bank_branch bb ON bb.institution_id = fi.id AND bb.branch_name = t.branch_name COLLATE utf8mb4_bin;\n"
        "\n"
        "-- SWIFT companions: uk_bank_identifier_type_value allows one row per\n"
        "-- BIC, so attach it to the head branch (lowest BLZ carrying it).\n"
        "-- A temporary table cannot be referenced twice in one query, hence\n"
        "-- the separate head-code staging table.\n"
        "CREATE TEMPORARY TABLE tmp_blz_head (\n"
        "    bic VARCHAR(11) NOT NULL PRIMARY KEY,\n"
        "    blz CHAR(8)     NOT NULL\n"
        ") ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;\n"
        "INSERT INTO tmp_blz_head\n"
        "SELECT bic, MIN(blz) FROM tmp_blz_code WHERE bic IS NOT NULL GROUP BY bic;\n"
        "INSERT INTO bank_identifier (institution_id, branch_id, identifier_type, identifier_value,\n"
        "                             country_code, status, source_id)\n"
        "SELECT fi.id, bb.id, 'SWIFT', t.bic, 'DE', 'ACTIVE', @src_id\n"
        "FROM tmp_blz_head h\n"
        "JOIN tmp_blz_code t ON t.blz = h.blz\n"
        "JOIN financial_institution fi\n"
        "  ON fi.name_en = t.inst_name COLLATE utf8mb4_bin AND fi.country_id = @de_id\n"
        "JOIN bank_branch bb ON bb.institution_id = fi.id AND bb.branch_name = t.branch_name COLLATE utf8mb4_bin;\n"
        "COMMIT;\n"
        "\n"
        "ALTER TABLE bank_branch DROP INDEX idx_blz_import_join;\n"
        "DROP TEMPORARY TABLE tmp_blz_code;\n"
        "DROP TEMPORARY TABLE tmp_blz_head;\n"
    )

    # Slug back-fill (V17 rule) scoped to the new DE rows.
    parts.append(
        "\n"
        "-- Slug back-fill for the new institutions (V17 rule, DE scope).\n"
        "UPDATE financial_institution fi\n"
        "JOIN (\n"
        "    SELECT x.id, x.candidate,\n"
        "           ROW_NUMBER() OVER (\n"
        "               PARTITION BY x.candidate\n"
        "               ORDER BY x.is_rule, x.id) AS rn\n"
        "    FROM (\n"
        "        SELECT fi2.id,\n"
        "               REGEXP_REPLACE(\n"
        "                   LEFT(REGEXP_REPLACE(LOWER(TRIM(fi2.name_en)), '[^0-9a-z]+', '-'), 100),\n"
        "                   '-+$', '') AS candidate,\n"
        "               1 AS is_rule\n"
        "        FROM financial_institution fi2\n"
        "        WHERE fi2.slug IS NULL\n"
        "          AND fi2.country_id = @de_id\n"
        "          AND fi2.name_en IS NOT NULL AND fi2.name_en <> ''\n"
        "        UNION ALL\n"
        "        SELECT id, slug, 0 AS is_rule\n"
        "        FROM financial_institution\n"
        "        WHERE slug IS NOT NULL\n"
        "    ) x\n"
        "    WHERE x.candidate IS NOT NULL AND x.candidate <> ''\n"
        ") ranked ON ranked.id = fi.id\n"
        "SET fi.slug = CASE\n"
        "    WHEN ranked.rn = 1 THEN ranked.candidate\n"
        "    ELSE CONCAT(LEFT(ranked.candidate, 120), '-', ranked.id)\n"
        "END;\n"
    )

    static_slugs = sorted(website_static_slugs())
    if static_slugs:
        reserved = ", ".join(f"'{slug}'" for slug in static_slugs)
        parts.append(
            "\n"
            "-- Website slug contract: never steal a published static slug.\n"
            "UPDATE financial_institution\n"
            "SET slug = CONCAT(LEFT(slug, 120), '-', id)\n"
            "WHERE country_id = @de_id\n"
            f"  AND slug IN ({reserved});\n"
        )

    # The two static DE pages fold by name and re-query the live API by their
    # static slug, so the directory rows must carry it (guard ran first).
    # Reverse yield keeps the fold possible if another country ever occupies
    # one of these slugs (IFSC production-import lesson).
    parts.append(
        "\n"
        "-- Static slug contract (deutsche-bank / commerzbank), idempotent.\n"
        "UPDATE financial_institution\n"
        "SET slug = CONCAT(LEFT(slug, 120), '-', id)\n"
        "WHERE country_id <> @de_id AND slug IN ('deutsche-bank', 'commerzbank');\n"
        "UPDATE financial_institution SET slug = 'deutsche-bank'\n"
        "WHERE country_id = @de_id AND name_en = 'Deutsche Bank';\n"
        "UPDATE financial_institution SET slug = 'commerzbank'\n"
        "WHERE country_id = @de_id AND name_en = 'Commerzbank';\n"
        "\n"
        "-- Verification counts.\n"
        "SELECT 'DE institutions' AS metric, COUNT(*) AS n FROM financial_institution\n"
        "WHERE country_id = @de_id\n"
        "UNION ALL\n"
        "SELECT 'DE branches', COUNT(*) FROM bank_branch bb\n"
        "JOIN financial_institution fi ON fi.id = bb.institution_id WHERE fi.country_id = @de_id\n"
        "UNION ALL\n"
        "SELECT 'DE BLZ identifiers', COUNT(*) FROM bank_identifier\n"
        "WHERE identifier_type = 'BANK_CODE' AND country_code = 'DE'\n"
        "UNION ALL\n"
        "SELECT 'DE SWIFT identifiers', COUNT(*) FROM bank_identifier\n"
        "WHERE identifier_type = 'SWIFT' AND country_code = 'DE';\n"
    )
    return "".join(parts)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=here.parent.parent / "data" / "blz",
                        help="directory holding BLZ_TXT.TXT")
    parser.add_argument("--out", type=Path, default=None,
                        help="output SQL path (default <data>/import_blz.sql)")
    parser.add_argument("--valid-from", default="2026-12-07",
                        help="validity start of the source file (update quarterly)")
    parser.add_argument("--valid-to", default="2027-03-07",
                        help="validity end of the source file (update quarterly)")
    args = parser.parse_args()

    records = parse_records(args.data / "BLZ_TXT.TXT")
    primary = select_primary(records)
    bic_rows = with_bic(primary)
    directory = build_directory(bic_rows)

    out = args.out or args.data / "import_blz.sql"
    out.write_text(build_sql(primary, bic_rows, directory, args.valid_from, args.valid_to),
                   encoding="utf-8")

    # Static search index for the /blz page (build-time rows + lazy-loaded pool).
    web_data = (here.parent.parent / "apps" / "web" / "src" / "lib" / "data"
                / "generated" / "blz-de.json")
    web_data.write_text(json.dumps({
        "meta": {
            "source": SOURCE_NAME,
            "provider": SOURCE_PROVIDER,
            "sourceUrl": SOURCE_URL,
            "websiteUrl": "https://www.bundesbank.de",
            "validFrom": args.valid_from,
            "validTo": args.valid_to,
            "retrievedAt": date.today().isoformat(),
        },
        "rows": [{"blz": r["blz"], "name": r["name"], "city": r["city"],
                  "plz": r["plz"], "bic": r["bic"] or None}
                 for r in sorted(primary, key=lambda r: r["blz"])],
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    print(f"records: {len(records)}  primary BLZ: {len(primary)}  "
          f"with BIC: {len(bic_rows)}  unique BIC: {len(directory)}")
    print(f"institutions: {len({r['name'] for r in primary})}  "
          f"branches: {len({(r['name'], r['city'] or r['name']) for r in primary})}")
    print(f"SQL: {out}")
    print(f"web index: {web_data}")
    print("sample:", [(r['blz'], r['name'], r['city'], r['bic'])
                      for r in sorted(primary, key=lambda r: r['blz'])[:3]])


if __name__ == "__main__":
    main()