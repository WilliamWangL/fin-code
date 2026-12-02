#!/usr/bin/env node
// IndexNow submission: read the live sitemap index, collect every page URL
// from the child sitemaps and POST them to api.indexnow.org (Bing, Yandex,
// Seznam and Naver share submissions). The key file lives in public/ and is
// served from the site root, which is how IndexNow verifies ownership.
//
// Usage:
//   node scripts/indexnow.mjs                 # submit https://fincode.ecommica.com
//   SITE_URL=http://localhost:3000 node scripts/indexnow.mjs --dry-run
//
// --dry-run collects and prints the URLs without submitting anything.

const SITE_URL = (process.env.SITE_URL || "https://fincode.ecommica.com").replace(/\/$/, "");
const KEY = "59e86ce1ade26f72b49066189daf689d";
const ENDPOINT = "https://api.indexnow.org/indexnow";
const BATCH_SIZE = 10000; // IndexNow allows up to 10k URLs per request.
const DRY_RUN = process.argv.includes("--dry-run");

const host = new URL(SITE_URL).host;

async function fetchText(url, attempts = 5) {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (err) {
      lastError = err;
      // The stack may still be rolling right after a deploy; back off and retry.
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
  }
  throw lastError;
}

function locs(xml) {
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1]);
}

async function collectUrls() {
  const index = await fetchText(`${SITE_URL}/sitemap.xml`);
  const entries = locs(index);
  const urls = new Set();
  for (const entry of entries) {
    if (entry.endsWith(".xml")) {
      for (const url of locs(await fetchText(entry))) urls.add(url);
    } else {
      urls.add(entry);
    }
  }
  // Only submit URLs on our own host; IndexNow rejects foreign hosts.
  return [...urls].filter((url) => {
    try {
      return new URL(url).host === host;
    } catch {
      return false;
    }
  });
}

async function submit(urlList) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host,
      key: KEY,
      keyLocation: `${SITE_URL}/${KEY}.txt`,
      urlList,
    }),
    signal: AbortSignal.timeout(60000),
  });
  // 200 = accepted, 202 = accepted pending key validation.
  if (res.status !== 200 && res.status !== 202) {
    throw new Error(`IndexNow returned HTTP ${res.status}: ${await res.text()}`);
  }
  console.log(`IndexNow accepted ${urlList.length} URLs (HTTP ${res.status}).`);
}

const urls = await collectUrls();
console.log(`Collected ${urls.length} URLs from ${SITE_URL}/sitemap.xml`);
if (urls.length === 0) {
  console.error("No URLs found - is the sitemap reachable?");
  process.exit(1);
}
if (DRY_RUN) {
  for (const url of urls) console.log(url);
} else {
  for (let i = 0; i < urls.length; i += BATCH_SIZE) {
    await submit(urls.slice(i, i + BATCH_SIZE));
  }
}