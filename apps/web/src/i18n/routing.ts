import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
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
  ],
  defaultLocale: "en",
  localePrefix: "always",
});

export type Locale = (typeof routing.locales)[number];
