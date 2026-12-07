"use client";

import { Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { localeNames } from "@/lib/site";

export function LocaleSwitcher() {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  // A native select keeps the 12 locales usable on narrow headers where a
  // button group would overflow; options show the native language names.
  return (
    <label className="flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card p-0.5 pl-1.5">
      <Languages className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <select
        aria-label={t("language")}
        value={locale}
        onChange={(event) =>
          router.replace(pathname, { locale: event.target.value })
        }
        className="cursor-pointer rounded-md bg-transparent py-1 pr-1 text-xs font-medium text-foreground outline-none"
      >
        {routing.locales.map((code) => (
          <option key={code} value={code} className="bg-card text-foreground">
            {localeNames[code] ?? code}
          </option>
        ))}
      </select>
    </label>
  );
}
