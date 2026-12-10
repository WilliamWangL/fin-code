export const siteConfig = {
  name: "FinCode",
  tagline: "Global Financial Data API",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://fincode.ecommica.com",
  apiBaseUrl:
    process.env.NEXT_PUBLIC_API_BASE_URL ?? "https://api.ecommica.com/v1",
  // Public PayPal client id for the checkout buttons (FIN-019); billing stays
  // hidden in the portal when it is not set.
  paypalClientId: process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ?? "",
  // GA4 measurement id for the gtag.js tag rendered in the locale layout.
  googleAnalyticsId: "G-1XRVXLMRD8",
  locales: [
    "en",
    "zh",
    "ru",
    "fr",
    "pt",
    "es",
    "de",
    "ja",
    "ko",
    "vi",
    "id",
    "th",
  ] as const,
  // Mainstream locales: prerendered at build time and submitted to search
  // engines with the full page inventory. The long-tail locales render on
  // demand (ISR) and only their main pages enter the sitemaps.
  sitemapLocales: ["en", "zh"] as const,
  defaultLocale: "en",
} as const;

/** Native display names for the locale switcher. */
export const localeNames: Record<string, string> = {
  en: "English",
  zh: "中文",
  ru: "Русский",
  fr: "Français",
  pt: "Português",
  es: "Español",
  de: "Deutsch",
  ja: "日本語",
  ko: "한국어",
  vi: "Tiếng Việt",
  id: "Bahasa Indonesia",
  th: "ไทย",
};

/** Flag asset shown beside each locale in the language switcher. */
export const localeFlags: Record<string, string> = {
  en: "/flags/us.svg",
  zh: "/flags/cn.svg",
  ru: "/flags/ru.svg",
  fr: "/flags/fr.svg",
  pt: "/flags/pt.svg",
  es: "/flags/es.svg",
  de: "/flags/de.svg",
  ja: "/flags/jp.svg",
  ko: "/flags/kr.svg",
  vi: "/flags/vn.svg",
  id: "/flags/id.svg",
  th: "/flags/th.svg",
};

/**
 * hreflang code for a UI locale. Simplified Chinese must be announced as
 * zh-Hans (Google maps bare "zh" ambiguously); every other locale is already
 * a valid BCP47 language tag.
 */
export function hreflangFor(locale: string): string {
  return locale === "zh" ? "zh-Hans" : locale;
}

/** <html lang> value: the region-qualified BCP47 tag for the UI locale. */
export function htmlLangFor(locale: string): string {
  return locale === "zh" ? "zh-CN" : locale;
}

/**
 * Build locale-aware alternates (hreflang + canonical) for a page path.
 * `path` is the un-prefixed route, e.g. "/swift-codes/ICBKCNBJ".
 */
export function alternatesFor(locale: string, path: string) {
  const clean = path.startsWith("/") ? path : `/${path}`;
  const suffix = clean === "/" ? "" : clean;
  const languages: Record<string, string> = {};
  for (const alt of siteConfig.locales) {
    languages[hreflangFor(alt)] = `/${alt}${suffix}`;
  }
  languages["x-default"] = `/${siteConfig.defaultLocale}${suffix}`;
  return {
    canonical: `/${locale}${suffix}`,
    languages,
  };
}
