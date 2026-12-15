import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import type { BreadcrumbItem } from "@/components/breadcrumb";
import { JsonLd } from "@/components/json-ld";
import { PageHeader } from "@/components/page-header";
import { Link } from "@/i18n/navigation";
import { blzMeta, blzRows, type BlzRow } from "@/lib/blz";
import { fetchBlz } from "@/lib/directory-api";
import { alternatesFor, siteConfig } from "@/lib/site";
import { breadcrumbListJsonLd } from "@/lib/structured-data";

/**
 * Per-code detail page for a German Bankleitzahl. The complete Bundesbank
 * dataset ships as a build-time index, so known codes render statically;
 * unknown forms fall back to the live /v1/blz endpoint (ISR-cached daily).
 */
export const revalidate = 86400;

export function generateStaticParams() {
  // The full pool is ~3.4k codes x 12 locales; pages render on demand (ISR)
  // from the static index instead of being prerendered at build time.
  return [];
}

function normalizeCode(raw: string): string | null {
  const value = raw.replace(/[\s-]/g, "");
  return /^\d{8}$/.test(value) ? value : null;
}

function staticRow(code: string): BlzRow | undefined {
  return blzRows.find((row) => row.blz === code);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}): Promise<Metadata> {
  const { locale, code } = await params;
  const t = await getTranslations({ locale, namespace: "blz" });
  const normalized = normalizeCode(code);
  const row = normalized ? staticRow(normalized) : undefined;
  const bankName = row?.name ?? (await fetchBlz(normalized ?? ""))?.bank.name_en ?? "";
  return {
    title: t("detailTitle", { code: normalized ?? code }),
    description: t("detailDescription", { code: normalized ?? code, bank: bankName }),
    alternates: alternatesFor(locale, `/blz/${normalized ?? code}`),
  };
}

export default async function BlzDetailPage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const normalized = normalizeCode(code);
  if (!normalized) notFound();

  const t = await getTranslations({ locale, namespace: "blz" });
  const tool = await getTranslations({ locale, namespace: "tool" });
  const common = await getTranslations({ locale, namespace: "common" });

  // Static dataset first; everything else is looked up live against /v1/blz.
  let row = staticRow(normalized);
  if (!row) {
    const live = await fetchBlz(normalized);
    if (live) {
      row = {
        blz: live.blz,
        name: live.bank.name_en,
        city: live.city ?? "",
        plz: live.postal_code ?? "",
        bic: live.bic ?? null,
      };
    }
  }
  if (!row) notFound();

  const breadcrumbs: BreadcrumbItem[] = [
    { label: common("breadcrumbHome"), href: "/" },
    { label: t("title"), href: "/blz" },
    { label: row.blz },
  ];

  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "long" });
  const validFrom = dateFormat.format(new Date(`${blzMeta.validFrom}T00:00:00Z`));
  const validTo = dateFormat.format(new Date(`${blzMeta.validTo}T00:00:00Z`));

  const facts: Array<{ label: string; value: string; href?: string }> = [
    { label: common("bank"), value: row.name },
    { label: common("city"), value: row.city },
    { label: tool("lookupPostalCodeLabel"), value: row.plz },
    { label: tool("lookupBicLabel"), value: row.bic ?? "—", href: row.bic ? `/swift-codes/${row.bic}` : undefined },
    { label: common("country"), value: t("countryName") },
    { label: tool("lookupStatusLabel"), value: "ACTIVE" },
  ].filter((fact) => fact.value);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <PageHeader
        title={row.blz}
        description={t("detailDescription", { code: row.blz, bank: row.name })}
        breadcrumbs={breadcrumbs}
      />

      {/* ── Code facts ────────────────────────────────────────────────── */}
      <section aria-labelledby="blz-facts" className="mt-10">
        <h2 id="blz-facts" className="sr-only">
          {t("detailTitle", { code: row.blz })}
        </h2>
        <dl className="max-w-2xl divide-y divide-border rounded-xl border border-border bg-card">
          {facts.map((fact) => (
            <div
              key={fact.label}
              className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm"
            >
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd className="text-right font-medium">
                {fact.href ? (
                  <Link href={fact.href} className="font-mono text-primary hover:underline">
                    {fact.value}
                  </Link>
                ) : (
                  fact.value
                )}
              </dd>
            </div>
          ))}
        </dl>
        <Link
          href="/blz"
          className="mt-6 inline-block text-sm font-medium text-primary hover:underline"
        >
          ← {t("backToDirectory")}
        </Link>
      </section>

      {/* ── Data source attribution ───────────────────────────────────── */}
      <section
        aria-labelledby="data-source"
        className="mt-16 rounded-xl border border-border bg-card p-6"
      >
        <h2 id="data-source" className="text-xl font-semibold tracking-tight">
          {t("sourceTitle")}
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          {t("sourceBody", { validFrom, validTo })}
        </p>
        <div className="mt-4 flex flex-col gap-2 text-sm">
          <a
            href={blzMeta.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary hover:underline"
          >
            {t("sourceLinkLabel")} — bundesbank.de
          </a>
          <a
            href={blzMeta.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline"
          >
            {t("sourceFileLinkLabel")}
          </a>
        </div>
      </section>

      <JsonLd data={breadcrumbListJsonLd(breadcrumbs, locale)} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: t("detailTitle", { code: row.blz }),
          description: t("detailDescription", { code: row.blz, bank: row.name }),
          inLanguage: locale,
          isPartOf: { "@type": "WebSite", name: siteConfig.name, url: siteConfig.url },
        }}
      />
    </div>
  );
}