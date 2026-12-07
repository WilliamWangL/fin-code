import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "./routing";

type Messages = Record<string, unknown>;

/**
 * Recursively merge locale messages over the English base so partially
 * translated locales fall back to English per key instead of failing to
 * render. The long-tail locales only ship the core UI namespaces.
 */
function mergeMessages(base: Messages, override: Messages): Messages {
  const merged: Messages = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const baseValue = merged[key];
    merged[key] =
      value !== null &&
      typeof value === "object" &&
      baseValue !== null &&
      typeof baseValue === "object"
        ? mergeMessages(baseValue as Messages, value as Messages)
        : value;
  }
  return merged;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  const baseMessages = (await import("../messages/en.json")).default;
  const messages =
    locale === "en"
      ? baseMessages
      : mergeMessages(
          baseMessages,
          (await import(`../messages/${locale}.json`)).default,
        );

  return {
    locale,
    messages,
    // 显式固定时区，避免服务端预渲染时 use-intl 报 ENVIRONMENT_FALLBACK
    // 并保证静态生成的日期格式确定性（门户用量页均使用 UTC 日期语义）
    timeZone: "UTC",
  };
});
