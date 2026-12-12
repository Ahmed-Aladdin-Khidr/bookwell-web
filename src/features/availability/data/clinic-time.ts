import { Temporal } from "@js-temporal/polyfill";
export type ClinicTime =
  | { kind: "invalid" }
  | { kind: "unique"; startsAt: number }
  | {
      kind: "ambiguous";
      earlier: number;
      later: number;
      earlierOffset: string;
      laterOffset: string;
    };
/** Interpret the clinic wall clock, never the browser/device timezone. */
export function resolveClinicTime(value: string, timeZone: string): ClinicTime {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    return { kind: "invalid" };
  try {
    const plain = Temporal.PlainDateTime.from(value);
    const earlier = plain.toZonedDateTime(timeZone, {
        disambiguation: "earlier",
      }),
      later = plain.toZonedDateTime(timeZone, { disambiguation: "later" });
    if (
      !earlier.toPlainDateTime().equals(plain) ||
      !later.toPlainDateTime().equals(plain)
    )
      return { kind: "invalid" };
    if (earlier.epochMilliseconds !== later.epochMilliseconds)
      return {
        kind: "ambiguous",
        earlier: earlier.epochMilliseconds,
        later: later.epochMilliseconds,
        earlierOffset: earlier.offset,
        laterOffset: later.offset,
      };
    return { kind: "unique", startsAt: earlier.epochMilliseconds };
  } catch {
    return { kind: "invalid" };
  }
}
