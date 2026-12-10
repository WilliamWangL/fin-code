import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import type { BreadcrumbItem } from "@/components/breadcrumb";
import { IdentifierDirectory } from "@/components/identifier-directory";
import { JsonLd } from "@/components/json-ld";
import { PageHeader } from "@/components/page-header";
import { Link } from "@/i18n/navigation";
import { buildDirectoryRows, type IdentifierTypeConfig } from "@/lib/directory";
import { guideBody, guideForFamily } from "@/lib/guides";
import { alternatesFor } from "@/lib/site";
import { breadcrumbListJsonLd } from "@/lib/structured-data";

export interface IdentifierDirectoryPageProps {
  locale: string;
  config: IdentifierTypeConfig;
  /** Optional live lookup box rendered between the header and the explainer. */
  lookup?: ReactNode;
}

/**
 * Shared renderer for identifier directory pages
 * (/swift-codes, /routing-numbers, /sort-codes, /bsb, /ifsc, /cnaps).
 *
 * Template: H1 + intro, optional live lookup box, "what is" explainer,
 * optional format spec, static directory table, FAQ, structured data.
 */
export async function IdentifierDirectoryPage({
  locale,
  config,
  lookup,
}: IdentifierDirectoryPageProps) {
  const { rows, countries } = buildDirectoryRows(config.type, locale);
  const t = await getTranslations({
    locale,
    namespace: `tool.${config.messageNamespace}`,
  });
  const common = await getTranslations({ locale, namespace: "common" });

  const breadcrumbs: BreadcrumbItem[] = [
    { label: common("breadcrumbHome"), href: "/" },
    { label: t("title") },
  ];

  const faqItems = [
    { question: t("detailFaq1Q"), answer: t("detailFaq1A") },
    { question: t("detailFaq2Q"), answer: t("detailFaq2A") },
  ];

  const guide = guideForFamily(config.type);
  const guideTitle = guide ? guideBody(guide, locale).title : undefined;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        breadcrumbs={breadcrumbs}
      />

      {lookup}

      {/* ── What is this identifier ───────────────────────────────────── */}
      <section aria-labelledby="what-is" className="mt-10 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 id="what-is" className="text-xl font-semibold tracking-tight">
            {t("whatTitle")}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {t("whatBody")}
          </p>
          {guide && guideTitle && (
            <Link
              href={`/guides/${guide.slug}`}
              className="mt-4 inline-block text-sm font-medium text-primary hover:underline"
            >
              {guideTitle} →
            </Link>
          )}
        </div>
        <dl className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-card p-6 sm:grid-cols-2 lg:grid-cols-1">
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {t("count", { count: rows.length })}
            </dt>
            <dd className="mt-1 text-sm">{common("verified")}: {rows.filter((row) => row.verified).length}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {common("country")}
            </dt>
            <dd className="mt-1 text-sm">{countries.length}</dd>
          </div>
        </dl>
      </section>

      {/* ── Format specification (when defined) ───────────────────────── */}
      {t.has("formatTitle") && (
        <section aria-labelledby="format-spec" className="mt-10">
          <h2 id="format-spec" className="text-xl font-semibold tracking-tight">
            {t("formatTitle")}
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {t("formatBody")}
          </p>
        </section>
      )}

      {/* ── Directory ─────────────────────────────────────────────────── */}
      <section aria-labelledby="directory" className="mt-10">
        <h2 id="directory" className="text-xl font-semibold tracking-tight">
          {t("title")}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("count", { count: rows.length })}
        </p>
        <div className="mt-6">
          <IdentifierDirectory rows={rows} />
        </div>
      </section>

      {/* ── Browse by country (L2 aggregation) ────────────────────────── */}
      {countries.length > 0 && (
        <section aria-labelledby="browse-country" className="mt-10">
          <h2 id="browse-country" className="text-xl font-semibold tracking-tight">
            {common("browseByCountry")}
          </h2>
          <ul className="mt-4 flex flex-wrap gap-3">
            {countries.map((option) => (
              <li key={option.iso2}>
                <Link
                  href={`/countries/${option.iso2}`}
                  className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium transition-colors hover:border-primary/50"
                >
                  {option.name}
                  <span className="text-xs text-muted-foreground">{option.iso2}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── FAQ ───────────────────────────────────────────────────────── */}
      <section aria-labelledby="directory-faq" className="mt-16">
        <h2 id="directory-faq" className="text-xl font-semibold tracking-tight">
          {t("faqTitle")}
        </h2>
        <div className="mt-4 divide-y divide-border rounded-xl border border-border bg-card">
          {faqItems.map((item) => (
            <details key={item.question} className="group px-6 py-4 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer items-center justify-between gap-4 text-sm font-medium">
                {item.question}
                <span className="text-muted-foreground transition-transform group-open:rotate-90" aria-hidden>
                  ›
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <JsonLd data={breadcrumbListJsonLd(breadcrumbs, locale)} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqItems.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: { "@type": "Answer", text: item.answer },
          })),
        }}
      />
    </div>
  );
}

/** Shared metadata generator for identifier directory pages. */
export async function identifierDirectoryMetadata(
  locale: string,
  config: IdentifierTypeConfig,
): Promise<Metadata> {
  const t = await getTranslations({
    locale,
    namespace: `tool.${config.messageNamespace}`,
  });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: alternatesFor(locale, config.basePath),
  };
}
