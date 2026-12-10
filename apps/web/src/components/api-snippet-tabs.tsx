"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { CodeBlock } from "@/components/code-block";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "curl", label: "curl" },
  { key: "python", label: "Python" },
  { key: "go", label: "Go" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

/**
 * Language-tabbed request examples for the identifier API conversion block.
 * All three snippets stay mounted (inactive ones hidden) so the full code is
 * present in the server-rendered HTML, not only after hydration.
 */
export function ApiSnippetTabs({
  snippets,
  response,
}: {
  snippets: Record<TabKey, string>;
  response: string;
}) {
  const t = useTranslations("detail");
  const [active, setActive] = useState<TabKey>("curl");

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label={t("apiTitle")} className="flex gap-2">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active === tab.key}
            onClick={() => setActive(tab.key)}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              active === tab.key
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {TABS.map((tab) => (
        <div key={tab.key} hidden={active !== tab.key}>
          <CodeBlock code={snippets[tab.key]} language={tab.label} />
        </div>
      ))}

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("apiResponse")}
        </p>
        <CodeBlock code={response} language="json" />
      </div>
    </div>
  );
}