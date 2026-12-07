import type { MetadataRoute } from "next";

import { routing } from "@/i18n/routing";
import { siteConfig } from "@/lib/site";

// Portal routes are private in every locale.
const PORTAL_PATHS = ["login", "register", "dashboard"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          ...routing.locales.flatMap((locale) =>
            PORTAL_PATHS.map((path) => `/${locale}/${path}`),
          ),
        ],
      },
    ],
    sitemap: `${siteConfig.url}/sitemap.xml`,
  };
}
