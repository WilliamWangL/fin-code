"use client";

import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Link } from "@/i18n/navigation";
import type { BlzRow } from "@/lib/blz";

/**
 * Case-insensitive substring match over bank name, city and BIC; the BLZ
 * column also matches separator-free input ("370 400 44" -> "37040044").
 */
function filterRows(rows: BlzRow[], query: string): BlzRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const qDigits = q.replace(/[\s-]/g, "");
  return rows.filter(
    (row) =>
      row.name.toLowerCase().includes(q) ||
      row.city.toLowerCase().includes(q) ||
      (row.bic ?? "").toLowerCase().includes(q) ||
      (qDigits.length > 0 && row.blz.includes(qDigits)),
  );
}

function BlzTable({ rows }: { rows: BlzRow[] }) {
  const t = useTranslations("blz");
  const common = useTranslations("common");

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("blzLabel")}</TableHead>
          <TableHead>{common("bank")}</TableHead>
          <TableHead>{common("city")}</TableHead>
          <TableHead>{t("bicLabel")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.blz}>
            <TableCell className="font-mono text-sm font-medium">
              <Link
                href={`/blz/${row.blz}`}
                className="text-primary hover:underline"
              >
                {row.blz}
              </Link>
            </TableCell>
            <TableCell className="text-sm">{row.name}</TableCell>
            <TableCell className="text-sm text-muted-foreground">
              {row.city}
            </TableCell>
            <TableCell className="font-mono text-sm">
              {row.bic ? (
                <Link
                  href={`/swift-codes/${row.bic}`}
                  className="text-primary hover:underline"
                >
                  {row.bic}
                </Link>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function BlzDirectoryLive({
  rows,
  totalCount,
}: {
  rows: BlzRow[];
  totalCount: number;
}) {
  const t = useTranslations("blz");
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const urlQuery = searchParams.get("q") ?? "";
  const [query, setQuery] = useState(urlQuery);
  const syncedQs = useRef<string | null>(null);

  // ── Search pool ───────────────────────────────────────────────────────
  // The full index (~3.4k rows) stays out of the page payload; it is fetched
  // once, on first interaction, from the static index route (same pattern
  // as /banks and /api/directory/banks-index).
  const [pool, setPool] = useState<BlzRow[] | null>(null);
  const poolRequested = useRef(false);
  const loadPool = useCallback(() => {
    if (poolRequested.current) return;
    poolRequested.current = true;
    fetch("/api/directory/blz-index")
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((payload: { rows?: BlzRow[] }) => setPool(payload.rows ?? []))
      .catch(() => setPool([]));
  }, []);

  // Mirror the query into the address bar (shareable links) without pushing
  // history entries; debounced so typing does not rewrite per keystroke.
  useEffect(() => {
    const trimmed = query.trim();
    const qs = trimmed ? `q=${encodeURIComponent(trimmed)}` : "";
    if (syncedQs.current === null) {
      syncedQs.current = qs;
      return;
    }
    if (qs === syncedQs.current) return;
    const timer = window.setTimeout(() => {
      syncedQs.current = qs;
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, pathname, router]);

  // Adopt URL changes that did not originate from the input (back/forward).
  useEffect(() => {
    if (urlQuery !== query.trim()) setQuery(urlQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQuery]);

  // A deep link (?q=) needs the full pool straight away.
  useEffect(() => {
    if (urlQuery) loadPool();
  }, [urlQuery, loadPool]);

  const filtered = useMemo(
    () => filterRows(pool ?? rows, query),
    [pool, rows, query],
  );
  const searching = query.trim().length > 0;

  return (
    <div className="space-y-4">
      <Input
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          loadPool();
        }}
        placeholder={t("searchPlaceholder")}
        aria-label={t("searchPlaceholder")}
        className="h-12 max-w-xl font-mono text-base"
        autoComplete="off"
        spellCheck={false}
      />
      <p className="text-sm text-muted-foreground">
        {searching
          ? t("resultCount", { count: filtered.length })
          : t("directoryBody", { count: totalCount })}
      </p>
      {filtered.length > 0 ? (
        <BlzTable rows={filtered} />
      ) : (
        <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          {t("noResults")}
        </p>
      )}
    </div>
  );
}

/**
 * German bank code (BLZ) directory. The prerendered HTML carries the top
 * rows; once hydrated the client component adds BLZ/name/city/BIC search over
 * the full Bundesbank index, loading it on first interaction.
 */
export function BlzDirectory({
  rows,
  totalCount,
}: {
  rows: BlzRow[];
  totalCount: number;
}) {
  return (
    <Suspense fallback={<BlzTable rows={rows} />}>
      <BlzDirectoryLive rows={rows} totalCount={totalCount} />
    </Suspense>
  );
}