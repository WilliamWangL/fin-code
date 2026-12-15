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
data_source                provenance row (guarded, re-runnable).

The generated JSON carries one row per BLZ plus the validity window of the
source file; the /blz page renders the top rows at build time and lazy-loads
the full index from /api/directory/blz-index.

Re-runnable: a defensive pre-clean removes the DE rows of a previous run
before insert. No financial_institution rows are created - the lookups answer
straight from the directory tables.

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
    return "\n".join(parts)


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
    print(f"SQL: {out}")
    print(f"web index: {web_data}")
    print("sample:", [(r['blz'], r['name'], r['city'], r['bic'])
                      for r in sorted(primary, key=lambda r: r['blz'])[:3]])


if __name__ == "__main__":
    main()