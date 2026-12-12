import type { Language } from "../../../core/i18n/messages";
export function formatSlotTime(
  stamp: number,
  timeZone: string,
  language: Language,
) {
  try {
    const date = new Intl.DateTimeFormat(language, {
      timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(stamp);
    const offset =
      new Intl.DateTimeFormat(language, {
        timeZone,
        timeZoneName: "shortOffset",
      })
        .formatToParts(stamp)
        .find((part) => part.type === "timeZoneName")?.value ?? timeZone;
    return `${date} (${offset})`;
  } catch {
    return new Date(stamp)
      .toISOString()
      .replace("T", " ")
      .replace(".000Z", " UTC");
  }
}
