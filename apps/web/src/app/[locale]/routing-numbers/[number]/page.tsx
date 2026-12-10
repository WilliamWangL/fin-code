import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";

import {
  IdentifierDetail,
  identifierDetailMetadata,
  liveIdentifierMetadata,
} from "@/components/identifier-detail";
import { identifierTypeConfigs } from "@/lib/directory";
import {
  formatIdentifier,
  getIdentifier,
  listIdentifiers,
  type IdentifierEntry,
  type Institution,
} from "@/lib/data";
import { institutionForLiveBank } from "@/lib/data/directory";
import { fetchRouting, type ApiRoutingData } from "@/lib/directory-api";
import { normalizeIdentifier } from "@/lib/identifiers";

const config = identifierTypeConfigs.ABA_ROUTING;

/** Revalidate static detail pages daily (ISR). */
export const revalidate = 86400;

export async function generateStaticParams() {
  return listIdentifiers(config.type).map(({ identifier }) => ({
    number: formatIdentifier(identifier.type, identifier.value),
  }));
}

/**
 * Renderer entry for a live API record. The API returns the bank name and
 * country only, so the directory record (slug, short name) is resolved by
 * normalised name; the fallback keeps the page renderable when the export
 * and the database disagree.
 */
function liveEntry(data: ApiRoutingData): IdentifierEntry {
  const institution: Institution =
    institutionForLiveBank(data.bank.name_en, data.bank.country) ?? {
      slug: `live-${data.bank.id}`,
      legalName: data.bank.name_en,
      nameEn: data.bank.name_en,
      nameLocal: data.bank.name_local ?? undefined,
      shortName: data.bank.short_name ?? data.bank.name_en,
      country: data.bank.country,
      institutionType: "BANK",
      website: data.bank.website ?? "",
      identifiers: [],
      branches: [],
    };
  return {
    identifier: {
      type: "ABA_ROUTING",
      value: data.routing_number,
      city: data.city ?? undefined,
      sourceId: data.source?.name ?? "live",
      verified: data.status === "ACTIVE",
    },
    institution,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; number: string }>;
}): Promise<Metadata> {
  const { locale, number } = await params;
  if (getIdentifier(config.type, number)) {
    return identifierDetailMetadata(locale, config, number);
  }

  const live = await fetchRouting(normalizeIdentifier(config.type, number));
  if (!live) {
    return identifierDetailMetadata(locale, config, number);
  }
  return liveIdentifierMetadata(locale, config, {
    code: formatIdentifier(config.type, live.routing_number),
    bankName: live.bank.name_en,
    shortName: live.bank.short_name,
    nameLocal: live.bank.name_local,
    country: live.bank.country,
  });
}

export default async function RoutingNumbersDetailPage({
  params,
}: {
  params: Promise<{ locale: string; number: string }>;
}) {
  const { locale, number } = await params;
  setRequestLocale(locale);

  // Static dataset first (curated sample pages); everything else is looked
  // up live against /v1/routing and ISR-cached for a day.
  let entry = getIdentifier(config.type, number);
  if (!entry) {
    const live = await fetchRouting(normalizeIdentifier(config.type, number));
    entry = live ? liveEntry(live) : undefined;
  }
  if (!entry) {
    notFound();
  }
  return <IdentifierDetail locale={locale} config={config} entry={entry} />;
}