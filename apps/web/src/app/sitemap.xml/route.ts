import { dataSources } from "@/lib/data/sources";
import { buildSitemapIndex, xmlResponse } from "@/lib/sitemap";

export const dynamic = "force-static";

export const revalidate = 86400;

/**
 * Child sitemaps exposed in the index, in crawl-priority order.
 *
 * `sitemap-banks.xml` lists the ASCII-slug institution pages (the indexable
 * L3 tier). CJK-slug records stay out of it because their pages are marked
 * noindex,follow; submitting them would only invite a crawl that cannot end
 * in an indexed URL.
 */
const INDEXED_SITEMAPS = [
  "sitemap-pages.xml",
  "sitemap-countries.xml",
  "sitemap-swift.xml",
  "sitemap-routing.xml",
  "sitemap-sort-codes.xml",
  "sitemap-bsb.xml",
  "sitemap-ifsc.xml",
  "sitemap-cnaps.xml",
  "sitemap-banks.xml",
];

export function GET() {
  const lastmod = dataSources.map((source) => source.retrievedAt).sort().at(-1);
  return xmlResponse(buildSitemapIndex(INDEXED_SITEMAPS, lastmod));
}
