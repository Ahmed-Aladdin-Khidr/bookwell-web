import type { Language } from "../../core/i18n/messages";
export const isClinicSlug = (slug: string) =>
  /^clinic-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
    slug,
  );
export function appPath(language: Language, section = "") {
  return (
    (language === "ar"
      ? import.meta.env.DEV
        ? "/app/ar/"
        : "/ar/app/"
      : "/app/") + section
  );
}
export function directoryRoute(
  path: string,
): { language: Language; slug?: string } | null {
  let language: Language = "en",
    rest: string;
  if (path.startsWith("/ar/app/")) {
    language = "ar";
    rest = path.slice(8);
  } else if (path.startsWith("/app/ar/")) {
    language = "ar";
    rest = path.slice(8);
  } else if (path.startsWith("/app/")) {
    rest = path.slice(5);
  } else return null;
  rest = rest.replace(/\/$/, "");
  if (rest === "clinics") return { language };
  if (rest.startsWith("clinics/")) return { language, slug: rest.slice(8) };
  return null;
}
