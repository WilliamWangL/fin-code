import { BANK_NAME_OVERLAYS } from "@/lib/data/bank-names-intl";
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

/** Per-locale bank overlays; zh keeps the original curated dictionary. */
const BANK_OVERLAYS: Record<string, Record<string, string>> = {
  zh: ZH_BANK_NAMES,
  ...BANK_NAME_OVERLAYS,
};

/**
 * Locale-aware institution display name.
 *
 * Locales with an overlay resolve by slug, then by exact English name (for
 * slug-less live rows); zh additionally accepts a Han local name (Chinese
 * institutions). Everything else keeps the English name: international bank
 * brands are referred to by their original spelling in most languages.
 */
export function localizedInstitutionName(
  locale: string,
  institution: NameableInstitution,
): string {
  if (locale === "en") return institution.nameEn;
  const overlay = BANK_OVERLAYS[locale];
  if (overlay) {
    const bySlug = institution.slug ? overlay[institution.slug] : undefined;
    if (bySlug) return bySlug;
    const byName = overlay[institution.nameEn];
    if (byName) return byName;
  }
  if (locale === "zh" && hasHan(institution.nameLocal)) return institution.nameLocal;
  return institution.nameEn;
}

/**
 * Country names come from the runtime CLDR registry (Intl.DisplayNames),
 * which covers every UI locale without a shipped dictionary. zh keeps the
 * curated short forms ("中国香港" instead of CLDR's full administrative
 * name) and falls back to CLDR zh-Hans for the rest.
 */
const regionNamesCache = new Map<string, Intl.DisplayNames | null>();

function regionNamesFor(locale: string): Intl.DisplayNames | null {
  const tag = locale === "zh" ? "zh-Hans" : locale;
  let names = regionNamesCache.get(tag);
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames([tag], { type: "region", fallback: "code" });
    } catch {
      names = null;
    }
    regionNamesCache.set(tag, names);
  }
  return names;
}

/** Locale-aware country display name (CLDR, zh curated override). */
export function localizedCountryName(
  locale: string,
  iso2: string,
  fallbackEn: string,
): string {
  if (locale === "en") return fallbackEn;
  if (locale === "zh") {
    const curated = ZH_COUNTRY_NAMES[iso2];
    if (curated) return curated;
  }
  try {
    const name = regionNamesFor(locale)?.of(iso2);
    if (name && name !== iso2) return name;
  } catch {
    // Malformed region codes fall through to the English fallback.
  }
  return fallbackEn;
}