import type { PatientAppointment } from "@aladdin/bookwell-contract/client";
export function clinicCalendarDay(stamp: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    calendar: "iso8601",
    numberingSystem: "latn",
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(stamp);
  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}
/** Advisory UI eligibility; the API rechecks identity, state, assignment and the booked clinic's day. */
export function canRequestArrival(
  appointment: PatientAppointment,
  now = Date.now(),
) {
  if (
    appointment.kind !== "clinic" ||
    appointment.status !== "scheduled" ||
    !appointment.practitionerAvailable ||
    appointment.arrivalRequestedAt != null ||
    appointment.checkedInAt != null
  )
    return false;
  try {
    return (
      clinicCalendarDay(now, appointment.clinic.timezone) ===
      clinicCalendarDay(appointment.startsAt, appointment.clinic.timezone)
    );
  } catch {
    return false;
  }
}
