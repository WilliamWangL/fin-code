import { hrefForIdentifier, listSitemapCodes } from "@/lib/data";
import { sourceById } from "@/lib/data/sources";
import { buildUrlset, xmlResponse } from "@/lib/sitemap";

export const dynamic = "force-static";

export const revalidate = 86400;

export function GET() {
  const entries = listSitemapCodes("ABA_ROUTING").map((code) => ({
    path: hrefForIdentifier("ABA_ROUTING", code.value),
    lastmod: sourceById[code.sourceId]?.retrievedAt,
    changefreq: "monthly" as const,
    priority: 0.7,
  }));
  return xmlResponse(buildUrlset(entries));
}
