import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ExternalLink, ShieldCheck } from "lucide-react";

import { BranchExplorer, type SnapshotBranch } from "@/components/branch-explorer";
import type { BreadcrumbItem } from "@/components/breadcrumb";
import { CodeBlock } from "@/components/code-block";
import { CopyButton } from "@/components/copy-button";
import { JsonLd } from "@/components/json-ld";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Link } from "@/i18n/navigation";
import {
  countryByIso2,
  formatIdentifier,
  hrefForIdentifier,
  institutions,
} from "@/lib/data";
import {
  branchCountOf,
  type Identifier,
  type Institution,
  type InstitutionType,
} from "@/lib/data/types";
import { identifierTypeLabel } from "@/lib/directory";
import { localizedCountryName, localizedInstitutionName } from "@/lib/entity-names";
import { decodeSlug, fetchBankBranches, fetchBankBySlug, type ApiBranch } from "@/lib/directory-api";
import { readBranchSnapshot, SSR_BRANCH_ROWS } from "@/lib/branch-snapshot";
import { sourceById } from "@/lib/data/sources";
import { alternatesFor, siteConfig } from "@/lib/site";
import { fitTitleWithBank } from "@/lib/seo";
import { breadcrumbListJsonLd, faqPageJsonLd } from "@/lib/structured-data";
import { cn, firstNonBlank } from "@/lib/utils";

export const revalidate = 86400;

// L3 long-tail slugs are not prerendered; they render on demand and stay
// cached for the route revalidation window (ISR).
export const dynamicParams = true;

export function generateStaticParams() {
  // L1 (static-only) records plus L2 (snapshot-backed) rows; live directory
  // records without a branch snapshot are excluded on purpose.
  return institutions
    .filter((institution) => !institution.liveKey || institution.branchSnapshotKey)
    .map((institution) => ({ slug: institution.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug: rawSlug } = await params;
  const slug = decodeSlug(rawSlug);
  const t = await getTranslations({ locale, namespace: "banks" });
  const institution = institutions.find((item) => item.slug === slug);
  // Slugs outside the directory index (dynamic long tail) resolve through
  // the API; returning {} here would inherit the homepage title/canonical.
  const live = institution ? null : await fetchBankBySlug(slug);
  const nameEn = institution
    ? institution.nameEn
    : live
      ? firstNonBlank(live.name_en, live.name_local, slug)
      : null;
  const countryIso2 = institution?.country ?? live?.country;
  if (!nameEn || !countryIso2) return {};
  const country = countryByIso2[countryIso2];
  const localName = localizedInstitutionName(locale, {
    slug,
    nameEn,
    nameLocal: institution?.nameLocal ?? live?.name_local,
  });
  return {
    title: fitTitleWithBank(
      (name) => t("bankMetaTitle", { bank: name }),
      localName !== nameEn ? localName : nameEn,
    ),
    description: t("bankMetaDescription", {
      bank: localName,
      country: localizedCountryName(locale, countryIso2, country?.nameEn ?? countryIso2),
    }),
    alternates: alternatesFor(locale, `/banks/${slug}`),
    ...(isLongTailSlug(slug)
      ? { robots: { index: false, follow: true } }
      : {}),
  };
}

/**
 * Institution records imported from the CNAPS dataset use the Chinese
 * registered name as their slug - about 3,500 of 4,150 rows, percent-encoded in
 * the URL. They hold real branch and code data but individually they are the
 * weakest pages on the site, so they stay reachable (follow) while being kept
 * out of the index until the domain can carry them.
 */
function isLongTailSlug(slug: string): boolean {
  return !/^[A-Za-z0-9._~-]+$/.test(slug);
}

/** Bare hostname for display; null when the record has no usable website. */
function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Maps an API branch row onto the explorer's snapshot-row shape. */
function liveBranchRow(row: ApiBranch): SnapshotBranch {
  return {
    name: row.branch_name,
    nameLocal: row.branch_name_en,
    city: row.city,
    state: row.state ?? row.province,
    address: row.address,
    postalCode: row.postal_code,
    code: row.code,
  };
}

/** Public API path that returns the record behind an identifier. */
function apiPathFor(identifier: Identifier): string {
  switch (identifier.type) {
    case "SWIFT":
    case "BIC":
      return `/swift/${identifier.value}`;
    case "ABA_ROUTING":
      return `/routing/${identifier.value}`;
    case "SORT_CODE":
      return `/sort-code/${formatIdentifier("SORT_CODE", identifier.value)}`;
    case "BSB":
      return `/bsb/${formatIdentifier("BSB", identifier.value)}`;
    case "IFSC":
      return `/ifsc/${identifier.value}`;
    case "CNAPS":
      return `/cnaps/${identifier.value}`;
    default:
      return `/banks/search?q=${encodeURIComponent(identifier.value)}&limit=5`;
  }
}

export default async function BankDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug: rawSlug } = await params;
  const slug = decodeSlug(rawSlug);
  setRequestLocale(locale);
  const institution = institutions.find((item) => item.slug === slug);
  // L3 = live directory record without a build-time branch snapshot. The
  // page still renders when the API is unreachable (directory index data),
  // but a slug unknown to both the index and the API is a genuine 404.
  const isLive = !institution || Boolean(institution.liveKey && !institution.branchSnapshotKey);

  let liveDetail: Awaited<ReturnType<typeof fetchBankBySlug>> = null;
  let liveInitialBranches: SnapshotBranch[] = [];
  let liveInitialCursor: string | null = null;
  if (isLive) {
    liveDetail = await fetchBankBySlug(slug);
    if (liveDetail) {
      const page = await fetchBankBranches(liveDetail.id, { limit: 50 });
      liveInitialBranches = (page?.branches ?? []).map(liveBranchRow);
      liveInitialCursor = page?.nextCursor ?? null;
    } else if (!institution) {
      notFound();
    }
  }

  const t = await getTranslations({ locale, namespace: "banks" });
  const common = await getTranslations({ locale, namespace: "common" });
  const detail = await getTranslations({ locale, namespace: "detail" });

  // Directory record wins for display fields; a slug the index missed
  // (dynamic long tail) renders straight from the API record. API columns
  // are nullable and can be blank (CNAPS import leaves short_name empty),
  // so resolve each name through the chain by content.
  const view: Institution = institution ?? {
    slug,
    legalName: firstNonBlank(liveDetail!.name_en, liveDetail!.name_local, slug),
    nameEn: firstNonBlank(liveDetail!.name_en, liveDetail!.name_local, slug),
    nameLocal: firstNonBlank(liveDetail!.name_local) || undefined,
    shortName: firstNonBlank(
      liveDetail!.short_name,
      liveDetail!.name_en,
      liveDetail!.name_local,
      slug,
    ),
    country: liveDetail!.country,
    institutionType: "BANK",
    website: liveDetail!.website ?? "",
    identifiers: [],
    branches: [],
  };
  const bankName = localizedInstitutionName(locale, view);
  // Never renders blank: the page title, breadcrumb and structured data all
  // key off it, and an empty label breaks the BreadcrumbList rich result.
  const displayName =
    bankName !== view.nameEn
      ? bankName
      : firstNonBlank(view.shortName, view.nameEn, view.nameLocal, view.slug);
  const liveIdentifiers: Identifier[] | null = liveDetail
    ? liveDetail.identifiers.map((item) => ({
        type: item.type as Identifier["type"],
        value: item.value,
        // The compact API payload carries no provenance block.
        sourceId: "",
        verified: true,
      }))
    : null;
  const identifiers = liveIdentifiers ?? view.identifiers;

  const country = countryByIso2[view.country];
  const countryName = country
    ? localizedCountryName(locale, country.iso2, country.nameEn)
    : view.country;
  const headOffice = view.branches[0];
  const websiteHost = hostnameOf(view.website);
  const branchCount = liveDetail ? liveDetail.branch_count : branchCountOf(view);

  const typeLabels: Record<InstitutionType, string> = {
    BANK: detail("typeBank"),
    CENTRAL_BANK: detail("typeCentralBank"),
    CREDIT_UNION: detail("typeCreditUnion"),
    PAYMENT_INSTITUTION: detail("typePaymentInstitution"),
  };
  const typeLabel = typeLabels[view.institutionType] ?? detail("typeBank");

  const primary =
    view.identifiers.find((item) => item.type === "SWIFT") ??
    view.identifiers[0];
  const apiPath = primary
    ? apiPathFor(primary)
    : `/banks/search?q=${encodeURIComponent(view.nameEn)}&limit=5`;
  const apiSnippet = `curl -s "${siteConfig.apiBaseUrl}${apiPath}" \\\n  -H "Authorization: Bearer sk_xxx"`;

  // Server-rendered branch rows: the explorer used to mount with a single head
  // office row and load the rest client-side, so the HTML carried almost no
  // branch content. The first slice of the snapshot is rendered here instead.
  const snapshotRows = view.branchSnapshotKey
    ? await readBranchSnapshot(view.branchSnapshotKey)
    : [];
  const initialBranches: SnapshotBranch[] = (
    snapshotRows.length > 0
      ? snapshotRows
      : view.branches.map((branch) => ({
          name: branch.name,
          nameLocal: branch.nameLocal ?? null,
          city: branch.city || null,
          state: null,
          address: branch.address ?? null,
          postalCode: null,
          code: null,
        }))
  ).slice(0, SSR_BRANCH_ROWS);

  const breadcrumbs: BreadcrumbItem[] = [
    { label: common("breadcrumbHome"), href: "/" },
    { label: t("title"), href: "/banks" },
    { label: displayName },
  ];

  // Answers are rendered from this record only, so they stay correct after the
  // owner edits a code instead of turning into stale template copy.
  const codeSummary = identifiers
    .slice(0, 4)
    .map((identifier) => formatIdentifier(identifier.type, identifier.value))
    .join(", ");
  const faqItems = [
    {
      question: t("faqIdentifiersQ", { bank: displayName }),
      answer:
        identifiers.length > 0
          ? t("faqIdentifiersA", {
              bank: displayName,
              codes: codeSummary,
              count: identifiers.length,
            })
          : t("faqIdentifiersANone", { bank: displayName }),
    },
    {
      question: t("faqBranchesQ", { bank: displayName }),
      answer: t("faqBranchesA", {
        bank: displayName,
        count: branchCount,
        country: countryName,
      }),
    },
    ...(headOffice
      ? [
          {
            question: t("faqHqQ", { bank: displayName }),
            answer: t("faqHqA", {
              bank: displayName,
              office: [headOffice.name, headOffice.city].filter(Boolean).join(", "),
            }),
          },
        ]
      : []),
  ];

  // Other institutions in the same country.
  const related = institutions
    .filter((item) => item.country === view.country && item.slug !== view.slug)
    .slice(0, 6);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <PageHeader
        title={bankName}
        description={
          view.legalName !== view.nameEn ? view.legalName : undefined
        }
        breadcrumbs={breadcrumbs}
        badge={<Badge variant="outline">{typeLabel}</Badge>}
      />

      <div className="mt-10 grid gap-6 lg:grid-cols-3">
        {/* ── Overview ────────────────────────────────────────────────── */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("overview")}</CardTitle>
            <CardDescription>{displayName}</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {detail("legalName")}
                </dt>
                <dd className="mt-1 text-sm font-medium">{view.legalName}</dd>
              </div>
              {view.nameLocal && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {detail("localName")}
                  </dt>
                  <dd className="mt-1 text-sm font-medium">{view.nameLocal}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {common("country")}
                </dt>
                <dd className="mt-1 text-sm font-medium">
                  <Link
                    href={`/countries/${view.country}`}
                    className="text-primary hover:underline"
                  >
                    {countryName} ({view.country})
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {detail("institutionType")}
                </dt>
                <dd className="mt-1 text-sm font-medium">{typeLabel}</dd>
              </div>
              {headOffice && (
                <div className="sm:col-span-2">
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {common("headOffice")}
                  </dt>
                  <dd className="mt-1 text-sm font-medium">
                    {[headOffice.name, headOffice.city].filter(Boolean).join(", ")}
                    {headOffice.address ? ` · ${headOffice.address}` : ""}
                  </dd>
                </div>
              )}
              {websiteHost && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {common("website")}
                  </dt>
                  <dd className="mt-1">
                    <a
                      href={view.website}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                    >
                      {websiteHost}
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>

        {/* ── Quick stats ─────────────────────────────────────────────── */}
        <Card>
          <CardHeader>
            <CardTitle>{detail("allIdentifiers")}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t("identifiersColumn")}
                </dt>
                <dd className="mt-0.5 font-medium">
                  {t("identifiersCount", { count: identifiers.length })}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t("branchesColumn")}
                </dt>
                <dd className="mt-0.5 font-medium">{t("branchesCount", { count: branchCount })}</dd>
              </div>
              {country && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {common("country")}
                  </dt>
                  <dd className="mt-0.5">
                    <Link
                      href={`/iban/${country.iso2}`}
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      {countryName}
                    </Link>
                  </dd>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>
      </div>

      {/* ── Identifiers ───────────────────────────────────────────────── */}
      {identifiers.length > 0 && (
        <section aria-labelledby="bank-identifiers" className="mt-10">
          <h2 id="bank-identifiers" className="text-xl font-semibold tracking-tight">
            {detail("allIdentifiers")}
          </h2>
          <div className="mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{common("type")}</TableHead>
                  <TableHead>{common("value")}</TableHead>
                  <TableHead>{common("branch")}</TableHead>
                  <TableHead>{common("status")}</TableHead>
                  <TableHead>{common("dataSource")}</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">{common("copy")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {identifiers.map((identifier) => {
                  const source = sourceById[identifier.sourceId];
                  const formatted = formatIdentifier(identifier.type, identifier.value);
                  return (
                    <TableRow key={`${identifier.type}-${identifier.value}`}>
                      <TableCell className="text-sm">
                        {identifierTypeLabel(common, identifier.type)}
                      </TableCell>
                      <TableCell className="font-mono text-sm font-medium">
                        <Link
                          href={hrefForIdentifier(identifier.type, identifier.value)}
                          className="text-primary hover:underline"
                        >
                          {formatted}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm">
                        {identifier.label ?? identifier.city ?? "—"}
                      </TableCell>
                      <TableCell>
                        {identifier.verified ? (
                          <Badge variant="success">
                            <ShieldCheck className="h-3 w-3" aria-hidden />
                            {common("verified")}
                          </Badge>
                        ) : (
                          <Badge variant="outline">{common("unverified")}</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {identifier.sourceId ? (
                          <>
                            {source?.name ?? identifier.sourceId}
                            {source ? ` · ${source.retrievedAt}` : ""}
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <CopyButton value={formatted} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      {/* ── Branches ──────────────────────────────────────────────────── */}
      {view.branchSnapshotKey ? (
        <section aria-labelledby="bank-branches" className="mt-10">
          <h2 id="bank-branches" className="text-xl font-semibold tracking-tight">
            {detail("branchInformation")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("branchesCount", { count: branchCount })}
          </p>
          <div className="mt-4">
            <BranchExplorer
              snapshotKey={view.branchSnapshotKey}
              initialBranches={initialBranches}
            />
          </div>
        </section>
      ) : isLive ? (
        <section aria-labelledby="bank-branches" className="mt-10">
          <h2 id="bank-branches" className="text-xl font-semibold tracking-tight">
            {detail("branchInformation")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("branchesCount", { count: branchCount })}
          </p>
          <div className="mt-4">
            <BranchExplorer
              apiSlug={slug}
              initialBranches={liveInitialBranches}
              initialCursor={liveInitialCursor}
            />
          </div>
        </section>
      ) : view.branches.length > 0 ? (
        <section aria-labelledby="bank-branches" className="mt-10">
          <h2 id="bank-branches" className="text-xl font-semibold tracking-tight">
            {detail("branchInformation")}
          </h2>
          <div className="mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{common("branch")}</TableHead>
                  <TableHead>{common("city")}</TableHead>
                  <TableHead>{common("address")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.branches.map((branch) => (
                  <TableRow key={branch.slug}>
                    <TableCell className="text-sm font-medium">
                      {branch.name}
                      {branch.nameLocal ? ` · ${branch.nameLocal}` : ""}
                    </TableCell>
                    <TableCell className="text-sm">{branch.city}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {branch.address ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}

      {/* ── API conversion card ───────────────────────────────────────── */}
      <section aria-labelledby="bank-api" className="mt-10">
        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-6 sm:p-8">
          <div className="grid gap-6 lg:grid-cols-2 lg:items-center">
            <div>
              <h2 id="bank-api" className="text-lg font-semibold tracking-tight">
                {t("apiCardTitle")}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">{t("apiCardBody")}</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href="/register" className={cn(buttonVariants())}>
                  {common("getApiKey")}
                </Link>
                <Link href="/docs" className={cn(buttonVariants({ variant: "outline" }))}>
                  {common("learnMore")}
                </Link>
              </div>
            </div>
            <CodeBlock code={apiSnippet} language="bash" />
          </div>
        </div>
      </section>

      {/* ── Related banks ─────────────────────────────────────────────── */}
      {related.length > 0 && country && (
        <section aria-labelledby="related-banks" className="mt-10">
          <h2 id="related-banks" className="text-xl font-semibold tracking-tight">
            {common("relatedBanks", { country: countryName })}
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((candidate) => {
              const swift =
                candidate.identifiers.find((item) => item.type === "SWIFT") ??
                candidate.identifiers[0];
              const candidateBranches =
                candidate.branchSnapshotCount ?? candidate.branches.length;
              return (
                <li key={candidate.slug}>
                  <Link
                    href={`/banks/${candidate.slug}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {localizedInstitutionName(locale, candidate)}
                      </span>
                      <span className="block truncate font-mono text-xs text-muted-foreground">
                        {swift ? formatIdentifier(swift.type, swift.value) : candidate.shortName}
                      </span>
                    </span>
                    {candidateBranches > 0 ? (
                      <Badge variant="outline" className="shrink-0">
                        {t("branchesCount", { count: candidateBranches })}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="shrink-0">
                        {t("identifiersCount", { count: candidate.identifiers.length })}
                      </Badge>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* ── FAQ ───────────────────────────────────────────────────────── */}
      <section aria-labelledby="bank-faq" className="mt-16">
        <h2 id="bank-faq" className="text-xl font-semibold tracking-tight">
          {t("faqTitle")}
        </h2>
        <div className="mt-4 divide-y divide-border rounded-xl border border-border bg-card">
          {faqItems.map((item) => (
            <details
              key={item.question}
              className="group px-6 py-4 [&_summary::-webkit-details-marker]:hidden"
            >
              <summary className="flex cursor-pointer items-center justify-between gap-4 text-sm font-medium">
                {item.question}
                <span
                  className="text-muted-foreground transition-transform group-open:rotate-90"
                  aria-hidden
                >
                  ›
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <JsonLd data={breadcrumbListJsonLd(breadcrumbs, locale)} />
      <JsonLd data={faqPageJsonLd(faqItems)} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: bankName,
          description: t("bankMetaDescription", {
            bank: bankName,
            country: countryName,
          }),
          inLanguage: locale,
          isPartOf: { "@type": "WebSite", name: siteConfig.name, url: siteConfig.url },
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BankOrCreditUnion",
          name: bankName,
          legalName: view.legalName,
          ...(view.nameLocal ? { alternateName: view.nameLocal } : {}),
          // Percent-encode the slug segment so the structured-data URL
          // matches the canonical link (CJK slugs arrive raw here).
          url: `${siteConfig.url}/${locale}/banks/${encodeURIComponent(view.slug)}`,
          ...(view.website ? { sameAs: [view.website] } : {}),
          ...(country ? { areaServed: countryName } : {}),
          ...(headOffice?.city
            ? {
                address: {
                  "@type": "PostalAddress",
                  ...(headOffice.address ? { streetAddress: headOffice.address } : {}),
                  addressLocality: headOffice.city,
                  addressCountry: view.country,
                },
              }
            : {}),
          identifier: view.identifiers.map((identifier) => ({
            "@type": "PropertyValue",
            propertyID: identifier.type,
            value: formatIdentifier(identifier.type, identifier.value),
          })),
        }}
      />
    </div>
  );
}
