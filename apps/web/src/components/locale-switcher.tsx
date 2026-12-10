"use client";

import { Check, ChevronDown } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { localeFlags, localeNames } from "@/lib/site";
import { cn } from "@/lib/utils";

/**
 * Language switcher with a flag per locale. A custom listbox replaces the
 * native select so the flag renders identically everywhere (flag emoji are
 * missing on Windows); the trigger stays compact enough for narrow headers.
 */
export function LocaleSwitcher() {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Dismiss on outside pointer events and Escape, like a native popover.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const select = (code: string) => {
    setOpen(false);
    if (code !== locale) router.replace(pathname, { locale: code });
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={t("language")}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50"
      >
        <Image
          src={localeFlags[locale] ?? "/flags/us.svg"}
          alt=""
          width={18}
          height={12}
          unoptimized
          className="h-3 w-[18px] shrink-0 rounded-[2px] object-cover"
        />
        <span className="hidden sm:inline">{localeNames[locale] ?? locale}</span>
        <ChevronDown
          className={cn(
            "h-3 w-3 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={t("language")}
          className="absolute right-0 z-50 mt-1 max-h-80 w-48 overflow-auto rounded-lg border border-border bg-card p-1 shadow-lg"
        >
          {routing.locales.map((code) => (
            <li key={code} role="option" aria-selected={code === locale}>
              <button
                type="button"
                onClick={() => select(code)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted",
                  code === locale ? "font-semibold text-primary" : "text-foreground",
                )}
              >
                <Image
                  src={localeFlags[code] ?? "/flags/us.svg"}
                  alt=""
                  width={18}
                  height={12}
                  unoptimized
                  className="h-3 w-[18px] shrink-0 rounded-[2px] object-cover"
                />
                <span className="flex-1">{localeNames[code] ?? code}</span>
                {code === locale && <Check className="h-3 w-3 shrink-0" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}