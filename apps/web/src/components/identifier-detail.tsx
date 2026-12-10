import { ExternalLink, ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { ApiSnippetTabs } from "@/components/api-snippet-tabs";
import type { BreadcrumbItem } from "@/components/breadcrumb";
import { JsonLd } from "@/components/json-ld";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Link } from "@/i18n/navigation";
import { identifierTypeLabel, type IdentifierTypeConfig } from "@/lib/directory";
import { localizedCountryName, localizedInstitutionName } from "@/lib/entity-names";
import {
  countryByIso2,
  formatIdentifier,
  hrefForIdentifier,
  type IdentifierEntry,
} from "@/lib/data";
import { sourceById } from "@/lib/data/sources";
import { breakdownFor } from "@/lib/identifier-breakdown";
import {
  checkAbaFormat,
  checkBsbFormat,
  checkCnapsFormat,
  checkIfscFormat,
  checkSortCodeFormat,
  checkSwiftFormat,
} from "@/lib/identifiers";
import { alternatesFor, siteConfig } from "@/lib/site";
import { fitTitleWithBank } from "@/lib/seo";
import { lookupConfigs, type LookupType } from "@/lib/lookup";
import { breadcrumbListJsonLd, faqPageJsonLd } from "@/lib/structured-data";
import { cn } from "@/lib/utils";

/** Bare hostname for display; null when the record has no usable website. */
function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function formatCheckFor(type: string, value: string) {
  switch (type) {
    case "SWIFT":
      return checkSwiftFormat(value);
    case "ABA_ROUTING":
      return checkAbaFormat(value);
    case "SORT_CODE":
      return checkSortCodeFormat(value);
    case "BSB":
      return checkBsbFormat(value);
    case "IFSC":
      return checkIfscFormat(value);
    case "CNAPS":
      return checkCnapsFormat(value);
    default:
      return undefined;
  }
}

export interface IdentifierDetailProps {
  locale: string;
  config: IdentifierTypeConfig;
  entry: IdentifierEntry;
}

/**
 * Shared renderer for identifier detail pages
 * (/swift-codes/[code], /routing-numbers/[number], ...).
 *
 * Follows the SEO page template from the specification: title, H1,
 * breadcrumb, summary, bank information, related codes, FAQ, last updated.
 */
export async function IdentifierDetail({ locale, config, entry }: IdentifierDetailProps) {
  const { identifier, institution } = entry;
  const country = countryByIso2[institution.country];
  const source = sourceById[identifier.sourceId];
  const bankName = localizedInstitutionName(locale, institution);
  const countryName = country
    ? localizedCountryName(locale, country.iso2, country.nameEn)
    : institution.country;
  const common = await getTranslations({ locale, namespace: "common" });
  const detail = await getTranslations({ locale, namespace: "detail" });
  const tool = await getTranslations({ locale, namespace: `tool.${config.messageNamespace}` });
  const structure = await getTranslations({ locale, namespace: "breakdown" });

  const displayValue = formatIdentifier(identifier.type, identifier.value);
  const formatCheck = formatCheckFor(identifier.type, identifier.value);

  const breadcrumbs: BreadcrumbItem[] = [
    { label: common("breadcrumbHome"), href: "/" },
    { label: tool("title"), href: config.basePath },
    // L2 country aggregation layer in the four-level trail (L1 family ->
    // L2 country -> L4 code); the bank (L3) is linked from the summary card.
    ...(country
      ? [{ label: countryName, href: `/countries/${country.iso2}` }]
      : []),
    { label: displayValue },
  ];

  // Related identifiers of the same type in the same country (other institutions);
  // same-city records surface first so the block reflects the closest matches.
  const related = (await import("@/lib/data"))
    .listIdentifiersByCountry(identifier.type, institution.country)
    .filter((candidate) => candidate.institution.slug !== institution.slug)
    .sort(
      (a, b) =>
        Number(b.identifier.city === identifier.city) -
        Number(a.identifier.city === identifier.city),
    )
    .slice(0, 6);

  // Previous/next of the same type: without them a long-tail code could only be
  // discovered through the sitemap, never by following links.
  const siblings = (await import("@/lib/data"))
    .listIdentifiers(identifier.type)
    .slice()
    .sort((a, b) => a.identifier.value.localeCompare(b.identifier.value));
  const position = siblings.findIndex(
    (candidate) => candidate.identifier.value === identifier.value,
  );
  const previous = position > 0 ? siblings[position - 1] : undefined;
  const next = position >= 0 ? siblings[position + 1] : undefined;

  const faqItems = [
    { question: tool("detailFaq1Q"), answer: tool("detailFaq1A") },
    { question: tool("detailFaq2Q"), answer: tool("detailFaq2A") },
  ];

  const typeLabel = identifierTypeLabel(common, identifier.type);
  const breakdown = breakdownFor(identifier.type, identifier.value);

  // API conversion block: real request examples against the public endpoint
  // that backs this page, plus a representative response payload.
  const lookup = lookupConfigs[identifier.type as LookupType];
  const apiPath = lookup ? `/${lookup.endpoint}/${displayValue}` : null;
  const apiBase = siteConfig.apiBaseUrl;
  const apiSnippets =
    lookup && apiPath
      ? {
          curl: `curl -s "${apiBase}${apiPath}" \\\n  -H "Authorization: Bearer sk_xxx"`,
          python: `import requests\n\nresp = requests.get(\n    "${apiBase}${apiPath}",\n    headers={"Authorization": "Bearer sk_xxx"},\n)\nprint(resp.json())`,
          go: `req, _ := http.NewRequest("GET", "${apiBase}${apiPath}", nil)\nreq.Header.Set("Authorization", "Bearer sk_xxx")\nresp, _ := http.DefaultClient.Do(req)\ndefer resp.Body.Close()\nbody, _ := io.ReadAll(resp.Body)\nfmt.Println(string(body))`,
        }
      : null;
  const apiResponse = lookup
    ? JSON.stringify(
        {
          data: {
            [lookup.valueKey]: identifier.value,
            bank: {
              id: "inst_123",
              name_en: institution.nameEn,
              country: institution.country,
            },
            ...(identifier.city ? { city: identifier.city } : {}),
            status: "ACTIVE",
          },
        },
        null,
        2,
      )
    : "";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <PageHeader
        title={
          <span className="font-mono break-all">
            {displayValue}
            <span className="mt-2 block font-sans text-base font-medium text-muted-foreground">
              {typeLabel} · {bankName}
            </span>
          </span>
        }
        description={undefined}
        breadcrumbs={breadcrumbs}
        badge={
          identifier.verified ? (
            <Badge variant="success">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              {common("verified")}
            </Badge>
          ) : (
            <Badge variant="outline">{common("unverified")}</Badge>
          )
        }
      />

      {/* ── Identifier summary ─────────────────────────────────────────── */}
      <div className="mt-10 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{detail("summary")}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {common("identifier")}
                </dt>
                <dd className="mt-1 font-mono text-lg font-semibold break-all">{displayValue}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {common("type")}
                </dt>
                <dd className="mt-1 text-sm font-medium">{typeLabel}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {common("bank")}
                </dt>
                <dd className="mt-1 text-sm font-medium">
                  <Link href={`/banks/${institution.slug}`} className="text-primary hover:underline">
                    {bankName}
                  </Link>
                </dd>
              </div>
              {identifier.city && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {common("city")}
                  </dt>
                  <dd className="mt-1 text-sm font-medium">{identifier.city}</dd>
                </div>
              )}
              {country && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {common("country")}
                  </dt>
                  <dd className="mt-1 text-sm font-medium">
                    <Link href={`/countries/${country.iso2}`} className="text-primary hover:underline">
                      {countryName} ({country.iso2})
                    </Link>
                  </dd>
                </div>
              )}
              {identifier.label && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {common("branch")}
                  </dt>
                  <dd className="mt-1 text-sm font-medium">{identifier.label}</dd>
                </div>
              )}
              {identifier.micr && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {common("micr")}
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-medium">{identifier.micr}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {common("status")}
                </dt>
                <dd className="mt-1 text-sm font-medium">{common("active")}</dd>
              </div>
            </dl>

            {formatCheck && (
              <div className="mt-6 rounded-lg border border-border bg-muted/40 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {detail("formatCheck")}
                </p>
                <p className="mt-1.5 text-sm">
                  {formatCheck.valid ? detail("formatValid") : detail("formatInvalid")}
                </p>
              </div>
            )}

            <p className="mt-6 text-xs text-muted-foreground">
              {detail("sourceNote", {
                source: source?.name ?? identifier.sourceId,
                type: source?.sourceType ?? "—",
                retrievedAt: source?.retrievedAt ?? "—",
              })}
            </p>
          </CardContent>
        </Card>

        {/* ── Bank information ──────────────────────────────────────────── */}
        <Card>
          <CardHeader>
            <CardTitle>{detail("bankInformation")}</CardTitle>
            <CardDescription>{bankName !== institution.nameEn ? bankName : institution.shortName}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {detail("legalName")}
                </dt>
                <dd className="mt-0.5 font-medium">{institution.legalName}</dd>
              </div>
              {institution.nameLocal && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {detail("localName")}
                  </dt>
                  <dd className="mt-0.5 font-medium">{institution.nameLocal}</dd>
                </div>
              )}
              {country && institution.branches.length > 0 && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {detail("hq")}
                  </dt>
                  <dd className="mt-0.5">
                    {institution.branches[0]?.city}, {countryName}
                  </dd>
                </div>
              )}
              {hostnameOf(institution.website) && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {common("website")}
                  </dt>
                  <dd className="mt-0.5">
                    <a
                      href={institution.website}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      {hostnameOf(institution.website)}
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
            <Link
              href={`/banks/${institution.slug}`}
              className="inline-flex text-sm font-medium text-primary hover:underline"
            >
              {bankName} →
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* ── Code structure ─────────────────────────────────────────────── */}
      {breakdown && (
        <section aria-labelledby="code-structure" className="mt-10">
          <h2 id="code-structure" className="text-xl font-semibold tracking-tight">
            {structure("title")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {structure(`standards.${breakdown.standardKey}`)}
          </p>
          <div className="mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">{common("value")}</TableHead>
                  <TableHead className="w-40">{common("type")}</TableHead>
                  <TableHead>{detail("aboutCode")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {breakdown.segments.map((segment, index) => (
                  <TableRow key={`${segment.labelKey}-${index}`}>
                    <TableCell className="font-mono text-sm font-semibold">
                      {segment.value || "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {structure(`labels.${segment.labelKey}`)}
                    </TableCell>
                    <TableCell className="text-sm leading-relaxed text-muted-foreground">
                      {structure(`hints.${segment.hintKey}`)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="mt-3 font-mono text-xs text-muted-foreground">{breakdown.mask}</p>
        </section>
      )}

      {/* ── All identifiers of this institution ─────────────────────────── */}
      {institution.identifiers.length > 0 && (
        <section aria-labelledby="all-identifiers" className="mt-10">
          <h2 id="all-identifiers" className="text-xl font-semibold tracking-tight">
            {detail("allIdentifiers")}
          </h2>
          <div className="mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{common("type")}</TableHead>
                  <TableHead>{common("value")}</TableHead>
                  <TableHead>{common("status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {institution.identifiers.map((item) => (
                  <TableRow key={`${item.type}-${item.value}`}>
                    <TableCell className="text-sm">
                      {identifierTypeLabel(common, item.type)}
                    </TableCell>
                    <TableCell className="font-mono text-sm font-medium">
                      <Link
                        href={hrefForIdentifier(item.type, item.value)}
                        className="text-primary hover:underline"
                      >
                        {formatIdentifier(item.type, item.value)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {item.verified ? (
                        <Badge variant="success">{common("verified")}</Badge>
                      ) : (
                        <Badge variant="outline">{common("unverified")}</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      {/* ── Related codes ───────────────────────────────────────────────── */}
      {related.length > 0 && country && (
        <section aria-labelledby="related-codes" className="mt-10">
          <h2 id="related-codes" className="text-xl font-semibold tracking-tight">
            {common("relatedBanks", { country: countryName })}
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((candidate) => (
              <li key={`${candidate.identifier.type}-${candidate.identifier.value}`}>
                <Link
                  href={hrefForIdentifier(candidate.identifier.type, candidate.identifier.value)}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50"
                >
                  <span className="min-w-0">
                    <span className="block font-mono text-sm font-medium">
                      {formatIdentifier(candidate.identifier.type, candidate.identifier.value)}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {localizedInstitutionName(locale, candidate.institution)}
                    </span>
                  </span>
                  <Badge variant="outline" className="shrink-0">
                    {identifierTypeLabel(common, candidate.identifier.type)}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── Neighbouring codes ─────────────────────────────────────────── */}
      {(previous || next) && (
        <nav aria-label={typeLabel} className="mt-10 grid gap-3 sm:grid-cols-2">
          {previous ? (
            <Link
              href={hrefForIdentifier(previous.identifier.type, previous.identifier.value)}
              rel="prev"
              className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50"
            >
              <span className="text-xs uppercase tracking-wide text-muted-foreground">
                {common("previousCode")}
              </span>
              <span className="mt-1 block font-mono text-sm font-medium">
                {formatIdentifier(previous.identifier.type, previous.identifier.value)}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {localizedInstitutionName(locale, previous.institution)}
              </span>
            </Link>
          ) : (
            <span aria-hidden />
          )}
          {next ? (
            <Link
              href={hrefForIdentifier(next.identifier.type, next.identifier.value)}
              rel="next"
              className="rounded-xl border border-border bg-card p-4 text-right transition-colors hover:border-primary/50"
            >
              <span className="text-xs uppercase tracking-wide text-muted-foreground">
                {common("nextCode")}
              </span>
              <span className="mt-1 block font-mono text-sm font-medium">
                {formatIdentifier(next.identifier.type, next.identifier.value)}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {localizedInstitutionName(locale, next.institution)}
              </span>
            </Link>
          ) : null}
        </nav>
      )}

      {/* ── API conversion ─────────────────────────────────────────────── */}
      {apiSnippets && (
        <section aria-labelledby="identifier-api" className="mt-10">
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-6 sm:p-8">
            <h2 id="identifier-api" className="text-lg font-semibold tracking-tight">
              {detail("apiTitle")}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">{detail("apiBody")}</p>
            <div className="mt-4">
              <ApiSnippetTabs snippets={apiSnippets} response={apiResponse} />
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href="/register" className={cn(buttonVariants())}>
                {common("getApiKey")}
              </Link>
              <Link href="/docs" className={cn(buttonVariants({ variant: "outline" }))}>
                {common("learnMore")}
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ── FAQ ────────────────────────────────────────────────────────── */}
      <section aria-labelledby="detail-faq" className="mt-10">
        <h2 id="detail-faq" className="text-xl font-semibold tracking-tight">
          {tool("faqTitle")}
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
        <p className="mt-4 text-xs text-muted-foreground">
          {common("lastUpdated")}: {source?.retrievedAt ?? "—"}
        </p>
      </section>

      <JsonLd data={breadcrumbListJsonLd(breadcrumbs, locale)} />
      <JsonLd data={faqPageJsonLd(faqItems)} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: tool("metaTitleDetail", { code: displayValue, bank: bankName }),
          description: tool("metaDescriptionDetail", {
            code: displayValue,
            bank: bankName,
            country: countryName,
          }),
          inLanguage: locale,
          isPartOf: { "@type": "WebSite", name: siteConfig.name, url: siteConfig.url },
        }}
      />
    </div>
  );
}

/** Shared metadata generator for identifier detail pages. */
export async function identifierDetailMetadata(
  locale: string,
  config: IdentifierTypeConfig,
  code: string,
) {
  const { getIdentifier, formatIdentifier } = await import("@/lib/data");
  const entry = getIdentifier(config.type, code);
  const tool = await getTranslations({
    locale,
    namespace: `tool.${config.messageNamespace}`,
  });
  if (!entry) {
    // Unknown code: keep the canonical on the requested URL (never collapse
    // it onto the family page) and stay out of the index.
    return {
      title: tool("title"),
      alternates: alternatesFor(locale, `${config.basePath}/${code}`),
      robots: { index: false, follow: true },
    };
  }
  const country = countryByIso2[entry.institution.country];
  const display = formatIdentifier(config.type, entry.identifier.value);
  const localizedName = localizedInstitutionName(locale, entry.institution);
  const bank =
    localizedName !== entry.institution.nameEn
      ? localizedName
      : entry.institution.shortName || entry.institution.nameEn;
  return {
    title: fitTitleWithBank(
      (name) => tool("metaTitleDetail", { code: display, bank: name }),
      bank,
    ),
    description: tool("metaDescriptionDetail", {
      code: display,
      bank: localizedInstitutionName(locale, entry.institution),
      country: localizedCountryName(
        locale,
        entry.institution.country,
        country?.nameEn ?? entry.institution.country,
      ),
    }),
    alternates: alternatesFor(locale, `${config.basePath}/${display}`),
  };
}

/**
 * Metadata for a live API record (a code outside the static dataset). The
 * bank name comes from the API response; the title uses the short name and
 * the shared length budget so long institution names cannot push the brand
 * suffix out of the search result.
 */
export async function liveIdentifierMetadata(
  locale: string,
  config: IdentifierTypeConfig,
  opts: { code: string; bankName: string; shortName?: string | null; country: string; nameLocal?: string | null },
) {
  const tool = await getTranslations({
    locale,
    namespace: `tool.${config.messageNamespace}`,
  });
  const country = countryByIso2[opts.country];
  const localizedName = localizedInstitutionName(locale, {
    nameEn: opts.bankName,
    nameLocal: opts.nameLocal,
  });
  const bank =
    localizedName !== opts.bankName ? localizedName : opts.shortName || opts.bankName;
  return {
    title: fitTitleWithBank(
      (name) => tool("metaTitleDetail", { code: opts.code, bank: name }),
      bank,
    ),
    description: tool("metaDescriptionDetail", {
      code: opts.code,
      bank: localizedName,
      country: localizedCountryName(locale, opts.country, country?.nameEn ?? opts.country),
    }),
    alternates: alternatesFor(locale, `${config.basePath}/${opts.code}`),
  };
}
