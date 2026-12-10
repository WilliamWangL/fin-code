import { countries, institutions, sourceById } from "@/lib/data";
import { branchCountOf } from "@/lib/data/types";
import { buildUrlset, xmlResponse } from "@/lib/sitemap";

export const dynamic = "force-static";

export const revalidate = 86400;

/**
 * Crawl-budget cap: submit only the 50 markets with the largest directory
 * branch volume (markets without institutions rank last, IBAN participants
 * first among them). The remaining country pages stay reachable through
 * the /countries directory and internal links.
 */
const COUNTRY_SITEMAP_LIMIT = 50;

export function GET() {
  const volumeByCountry = new Map<string, number>();
  for (const institution of institutions) {
    volumeByCountry.set(
      institution.country,
      (volumeByCountry.get(institution.country) ?? 0) + branchCountOf(institution),
    );
  }
  const top = [...countries]
    .sort(
      (a, b) =>
        (volumeByCountry.get(b.iso2) ?? 0) - (volumeByCountry.get(a.iso2) ?? 0) ||
        Number(b.iban.supported) - Number(a.iban.supported) ||
        a.iso2.localeCompare(b.iso2),
    )
    .slice(0, COUNTRY_SITEMAP_LIMIT);

  const ibanLastmod = sourceById["src-iban-registry"]?.retrievedAt;
  const entries = [
    ...top.map((country) => ({
      path: `/countries/${country.iso2}`,
      changefreq: "monthly" as const,
      priority: 0.7,
    })),
    ...top.map((country) => ({
      path: `/iban/${country.iso2}`,
      lastmod: ibanLastmod,
      changefreq: "monthly" as const,
      priority: 0.6,
    })),
  ];
  return xmlResponse(buildUrlset(entries));
}
