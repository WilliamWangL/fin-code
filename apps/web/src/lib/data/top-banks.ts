import sortCodeTop from "./generated/sort-code-top-banks.json";
import bsbTop from "./generated/bsb-top-banks.json";
import ifscTop from "./generated/ifsc-top-banks.json";
import cnapsTop from "./generated/cnaps-top-banks.json";
import routingTop from "./generated/routing-top-banks.json";
import type { IdentifierType } from "./types";

/**
 * One representative code per well-known institution, exported by
 * scripts/import/export_snapshot.py (top-N by branch / code count, which acts
 * as the prominence proxy). These rows drive the L1 directory tables, the
 * per-code sitemap entries and the statically pre-rendered detail pages.
 *
 * `slug` is the database institution slug (V17 backfill); it can be null for
 * routing rows whose institution did not match a directory record. `city` and
 * `nameLocal` are null when the source omits them.
 */
export interface TopBankRow {
  code: string;
  slug: string | null;
  nameEn: string;
  nameLocal: string | null;
  shortName: string;
  country: string;
  city: string | null;
  verified: boolean;
  sourceId: string;
  branchesCount: number;
}

const byFamily: Partial<Record<IdentifierType, TopBankRow[]>> = {
  SORT_CODE: sortCodeTop as TopBankRow[],
  BSB: bsbTop as TopBankRow[],
  IFSC: ifscTop as TopBankRow[],
  CNAPS: cnapsTop as TopBankRow[],
  ABA_ROUTING: routingTop as TopBankRow[],
};

/** Top-bank rows for one identifier family (empty for SWIFT / unexported). */
export function topBanksFor(type: IdentifierType): TopBankRow[] {
  return byFamily[type] ?? [];
}

/** Families that carry a top-bank export (the pSEO L1 tables). */
export const TOP_BANK_FAMILIES: IdentifierType[] = [
  "SORT_CODE",
  "BSB",
  "IFSC",
  "CNAPS",
  "ABA_ROUTING",
];