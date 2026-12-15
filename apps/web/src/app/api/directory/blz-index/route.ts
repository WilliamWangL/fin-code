import { blzRows } from "@/lib/blz";

/**
 * Full German BLZ index for the client directory's lazy-loaded search pool
 * (same pattern as /api/directory/banks-index). Statically generated and
 * CDN-cacheable; the page itself only prerenders the top rows.
 */
export const dynamic = "force-static";
export const revalidate = 86400;

export function GET() {
  return Response.json(
    { rows: blzRows },
    { headers: { "cache-control": "public, max-age=3600" } },
  );
}