import type { Language } from "./messages";
/** Only initializes UI state. Manual language switches remain authoritative. */
export function preferredLanguage(locales: readonly string[]): Language {
  for (const locale of locales) {
    const primary = locale.toLowerCase().split(/[-_]/)[0];
    if (primary === "ar" || primary === "en") return primary;
  }
  return "en";
}
export function defaultAppLanguage(
  path = location.pathname,
  locales: readonly string[] = navigator.languages?.length
    ? navigator.languages
    : [navigator.language],
): Language {
  if (/^\/(?:app\/)?ar(?:\/|$)/.test(path)) return "ar";
  return preferredLanguage(locales);
}
