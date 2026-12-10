import Image from "next/image";

import { cn } from "@/lib/utils";

// The FinCode monogram (blue F + teal C carrying the </> code glyph), derived
// from the brand lockup with the white backdrop removed so it sits cleanly on
// both light and dark surfaces.
export function BrandMark({ className }: { className?: string }) {
  return (
    <Image
      src="/brand/fincode-mark.png"
      alt=""
      width={32}
      height={32}
      aria-hidden
      loading="eager"
      className={cn("h-8 w-8 shrink-0", className)}
    />
  );
}

// Two-tone wordmark: navy "Fin" + teal "Code". The navy flips to the theme
// foreground in dark mode so the name stays legible on dark surfaces. The
// split is derived from the localized site name so non-"FinCode" values still
// render as a single span.
export function BrandWordmark({ name, className }: { name: string; className?: string }) {
  const idx = name.lastIndexOf("Code");
  const head = idx >= 0 ? name.slice(0, idx) : name;
  const tail = idx >= 0 ? name.slice(idx) : "";
  return (
    <span className={cn("text-lg font-semibold tracking-tight", className)}>
      <span className="text-[#152a47] dark:text-foreground">{head}</span>
      {tail ? <span className="text-[#0fb9a8]">{tail}</span> : null}
    </span>
  );
}