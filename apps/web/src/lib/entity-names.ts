import { ZH_BANK_NAMES, ZH_COUNTRY_NAMES } from "@/lib/data/zh-names";

/** Minimal institution shape needed to resolve a display name. */
export interface NameableInstitution {
  slug?: string | null;
  nameEn: string;
  nameLocal?: string | null;
}

function hasHan(value: string | null | undefined): value is string {
  return Boolean(value) && /[\u4e00-\u9fff]/.test(value as string);
}

/**
 * Locale-aware institution display name.
 *
 * zh prefers the curated overlay (by slug, then by exact English name for
 * slug-less live rows), then a Han local name (Chinese institutions), then
 * falls back to English. Other locales keep the English name: the dataset
 * carries no translations for them yet.
 */
export function localizedInstitutionName(
  locale: string,
  institution: NameableInstitution,
): string {
  if (locale !== "zh") return institution.nameEn;
  const bySlug = institution.slug ? ZH_BANK_NAMES[institution.slug] : undefined;
  if (bySlug) return bySlug;
  const byName = ZH_BANK_NAMES[institution.nameEn];
  if (byName) return byName;
  if (hasHan(institution.nameLocal)) return institution.nameLocal;
  return institution.nameEn;
}

/** Locale-aware country display name (zh overlay, else English). */
export function localizedCountryName(
  locale: string,
  iso2: string,
  fallbackEn: string,
): string {
  if (locale !== "zh") return fallbackEn;
  return ZH_COUNTRY_NAMES[iso2] ?? fallbackEn;
}