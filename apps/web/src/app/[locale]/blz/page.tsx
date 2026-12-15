import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { BlzDirectory } from "@/components/blz-directory";
import type { BreadcrumbItem } from "@/components/breadcrumb";
import { IdentifierLookup } from "@/components/identifier-lookup";
import { JsonLd } from "@/components/json-ld";
import { PageHeader } from "@/components/page-header";
import { Link } from "@/i18n/navigation";
import { BLZ_PREVIEW_ROWS, blzMeta, blzRows } from "@/lib/blz";
import { alternatesFor, siteConfig } from "@/lib/site";
import { breadcrumbListJsonLd } from "@/lib/structured-data";

/**
 * German bank code (Bankleitzahl, BLZ) lookup page backed by the official
 * Deutsche Bundesbank Bankleitzahlendatei. The live lookup box answers from
 * the API's bank_blz_directory (imported by scripts/import/import_blz.py);
 * the directory below browses the same dataset statically. The data source
 * and the Bundesbank website are credited at the bottom of the page.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "blz" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: alternatesFor(locale, "/blz"),
  };
}

export default async function BlzPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "blz" });
  const common = await getTranslations({ locale, namespace: "common" });

  const breadcrumbs: BreadcrumbItem[] = [
    { label: common("breadcrumbHome"), href: "/" },
    { label: t("title") },
  ];

  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "long" });
  const validFrom = dateFormat.format(new Date(`${blzMeta.validFrom}T00:00:00Z`));
  const validTo = dateFormat.format(new Date(`${blzMeta.validTo}T00:00:00Z`));

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        breadcrumbs={breadcrumbs}
      />

      {/* Live BLZ lookup (public /v1/blz endpoint, anonymous per-IP bucket). */}
      <IdentifierLookup type="BLZ" />

      {/* ── What is a BLZ ─────────────────────────────────────────────── */}
      <section aria-labelledby="what-is" className="mt-10 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 id="what-is" className="text-xl font-semibold tracking-tight">
            {t("whatTitle")}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {t("whatBody")}
          </p>
          <Link
            href="/swift-codes"
            className="mt-4 inline-block text-sm font-medium text-primary hover:underline"
          >
            {t("globalDirectoryLink")} →
          </Link>
        </div>
        <dl className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-card p-6 sm:grid-cols-2 lg:grid-cols-1">
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {t("directoryTitle")}
            </dt>
            <dd className="mt-1 text-sm">
              {t("directoryBody", { count: blzRows.length })}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {common("country")}
            </dt>
            <dd className="mt-1 text-sm">{t("countryName")}</dd>
          </div>
        </dl>
      </section>

      {/* ── German bank code directory ────────────────────────────────── */}
      <section aria-labelledby="blz-directory" className="mt-10">
        <h2 id="blz-directory" className="text-xl font-semibold tracking-tight">
          {t("directoryTitle")}
        </h2>
        <div className="mt-6">
          <BlzDirectory
            rows={blzRows.slice(0, BLZ_PREVIEW_ROWS)}
            totalCount={blzRows.length}
          />
        </div>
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
          name: t("title"),
          description: t("metaDescription"),
          inLanguage: locale,
          isPartOf: { "@type": "WebSite", name: siteConfig.name, url: siteConfig.url },
        }}
      />
    </div>
  );
}