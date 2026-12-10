/**
 * Title-length helpers for SEO metadata.
 *
 * Google truncates <title> around 60 English characters (roughly 30 CJK
 * characters, which render about twice as wide). The layout title template
 * appends " | FinCode" (10 characters) to every page title, so page-level
 * titles must fit the remaining budget. Long institution names are the only
 * unbounded part of a title; `fitTitleWithBank` shrinks them with an ellipsis
 * instead of letting Google cut the brand suffix or rewrite the title.
 */

/** Width units: CJK (and other wide scripts) count double. */
export function titleUnits(text: string): number {
  let units = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    units += code >= 0x2e80 ? 2 : 1;
  }
  return units;
}

/** " | FinCode" appended by the layout title template. */
const BRAND_SUFFIX_UNITS = 10;
const MAX_TITLE_UNITS = 60;

/**
 * Render a title template with a bank name, truncating the name so the whole
 * title (plus the brand suffix) stays within the search-result budget.
 * `render` interpolates the bank name into the localized template.
 */
export function fitTitleWithBank(
  render: (bank: string) => string,
  bank: string,
): string {
  const budget = MAX_TITLE_UNITS - BRAND_SUFFIX_UNITS;
  const full = render(bank);
  if (titleUnits(full) <= budget) return full;

  const fixedUnits = titleUnits(render(""));
  const allowed = budget - fixedUnits - 2; // one wide ellipsis
  if (allowed <= 0) return render("…");

  let name = "";
  let used = 0;
  for (const char of bank) {
    const width = titleUnits(char);
    if (used + width > allowed) break;
    name += char;
    used += width;
  }
  return render(`${name.trimEnd()}…`);
}