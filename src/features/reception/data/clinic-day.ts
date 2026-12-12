import { Temporal } from "@js-temporal/polyfill";
export type ClinicDayRange = { from: number; until: number };
export function clinicToday(timeZone: string, now = Date.now()) {
  return Temporal.Instant.fromEpochMilliseconds(now)
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .toString();
}
export function clinicDayRange(day: string, timeZone: string): ClinicDayRange {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error("invalid_clinic_day");
  const date = Temporal.PlainDate.from(day),
    start = date.toZonedDateTime(timeZone);
  if (start.toPlainDate().toString() !== day) throw Error("invalid_clinic_day");
  const from = start.epochMilliseconds,
    until = start.add({ days: 1 }).epochMilliseconds;
  if (
    !Number.isSafeInteger(from) ||
    from < 1 ||
    until <= from ||
    until - from > 7 * 86400000
  )
    throw Error("invalid_clinic_day");
  return { from, until };
}
